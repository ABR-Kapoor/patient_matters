import { Platform } from 'react-native';
import { API_BASE_URL, fetchWithAuth } from '../lib/fetchWithAuth';
import { cleanDoctorList, MIN_SYMPTOM_LENGTH, normalizeDoctorList } from '../lib/doctorList';

export interface VoiceSearchResult {
  transcript: string;
  query: string;
  reply: string;
  doctors: any[];
}

type TokenSource = string | (() => Promise<string | null>) | null | undefined;

function guessMime(uri: string): { name: string; type: string } {
  const ext = (uri.split('?')[0].split('.').pop() || '').toLowerCase();
  switch (ext) {
    case 'm4a':
      return { name: 'recording.m4a', type: 'audio/m4a' };
    case 'mp4':
      return { name: 'recording.mp4', type: 'audio/mp4' };
    case 'wav':
      return { name: 'recording.wav', type: 'audio/wav' };
    case '3gp':
      return { name: 'recording.3gp', type: 'audio/3gpp' };
    case 'webm':
    default:
      return { name: 'recording.webm', type: 'audio/webm' };
  }
}

async function buildAudioForm(uri: string): Promise<FormData> {
  const form = new FormData();

  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('wav') ? 'wav' : type.includes('mp4') ? 'm4a' : 'webm';
    form.append('audio', blob, `recording.${ext}`);
    return form;
  }

  const { name, type } = guessMime(uri);
  form.append('audio', { uri, name, type } as unknown as Blob);
  return form;
}

async function searchDoctors(transcript: string, token: TokenSource): Promise<VoiceSearchResult> {
  const symptoms = transcript.trim();

  if (symptoms.length < MIN_SYMPTOM_LENGTH) {
    throw new Error(`Please add a little more detail (at least ${MIN_SYMPTOM_LENGTH} characters).`);
  }

  const response = await fetchWithAuth('/api/ai-doctor-search', token, {
    method: 'POST',
    body: JSON.stringify({ symptoms }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || data?.message || 'Could not fetch doctors for that description.');
  }

  const list = normalizeDoctorList(data);

  if (!list) {
    throw new Error(data?.error || 'Could not read the doctor matches from the server.');
  }

  const doctors = cleanDoctorList(list);

  return {
    transcript: symptoms,
    query: symptoms,
    reply:
      doctors.length > 0
        ? `Aura AI found ${doctors.length} specialist${doctors.length === 1 ? '' : 's'} matching your symptoms.`
        : 'Aura AI could not find a specialist for that description. Try describing your symptoms differently.',
    doctors,
  };
}

const ELEVENLABS_STT_URL = 'https://api.elevenlabs.io/v1/speech-to-text';

async function resolveToken(tokenSource: TokenSource): Promise<string | null> {
  let resolved = typeof tokenSource === 'function' ? await tokenSource() : tokenSource;
  if (!resolved && typeof tokenSource === 'function') {
    const deadline = Date.now() + 3000;
    while (!resolved && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 300));
      resolved = await tokenSource();
    }
  }
  return resolved || null;
}

function uploadViaXhr(
  url: string,
  form: FormData,
  headers: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = 30000;
    for (const [key, value] of Object.entries(headers)) {
      if (value) xhr.setRequestHeader(key, value);
    }
    xhr.onload = () => {
      let data: any = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('Network error while uploading audio recording.'));
    xhr.ontimeout = () => reject(new Error('Voice transcription timed out. Please try again.'));
    xhr.send(form);
  });
}

async function transcribeWithElevenLabsDirect(uri: string): Promise<string> {
  const apiKey = process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY || '';
  if (!apiKey) {
    throw new Error('Missing ElevenLabs API key');
  }

  const form = new FormData();
  form.append('model_id', 'scribe_v2');

  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('wav') ? 'wav' : type.includes('mp4') ? 'm4a' : 'webm';
    form.append('file', blob, `recording.${ext}`);
    const response = await fetch(ELEVENLABS_STT_URL, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: form,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.detail?.message || data?.error || 'Could not transcribe the recording.');
    }
    return String(data?.text || '').trim();
  }

  const { name, type } = guessMime(uri);
  form.append('file', { uri, name, type } as unknown as Blob);
  const res = await uploadViaXhr(ELEVENLABS_STT_URL, form, { 'xi-api-key': apiKey });
  if (!res.ok) {
    throw new Error(res.data?.detail?.message || res.data?.error || 'Could not transcribe the recording.');
  }
  return String(res.data?.text || '').trim();
}

export const voiceService = {
  async search(uri: string, token: TokenSource): Promise<VoiceSearchResult> {
    let ok = false;
    let data: any = null;

    try {
      if (Platform.OS === 'web') {
        const form = await buildAudioForm(uri);
        const response = await fetchWithAuth('/api/speech-to-text', token, {
          method: 'POST',
          body: form,
          timeoutMs: 30000,
        });
        ok = response.ok;
        data = await response.json().catch(() => null);
      } else {
        const form = await buildAudioForm(uri);
        const authToken = await resolveToken(token);
        const res = await uploadViaXhr(
          `${API_BASE_URL}/api/speech-to-text`,
          form,
          authToken ? { Authorization: `Bearer ${authToken}` } : {},
        );
        ok = res.ok;
        data = res.data;
      }
    } catch {
      ok = false;
    }

    let transcript = ok ? String(data?.transcript || '').trim() : '';

    if (!ok) {
      // Fallback to direct ElevenLabs Scribe STT if backend /api/speech-to-text is missing its server key.
      transcript = await transcribeWithElevenLabsDirect(uri);
    }

    if (!transcript) {
      throw new Error("I couldn't hear anything. Please try again.");
    }

    return searchDoctors(transcript, token);
  },

  async searchText(query: string, token: TokenSource): Promise<VoiceSearchResult> {
    return searchDoctors(query, token);
  },
};

export default voiceService;
