import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Check, Mic, Search, Sparkles, Square, Star, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { ElevenLabsVoiceOrb } from './ElevenLabsVoiceOrb';
import { DoctorResultCard } from './DoctorResultCard';
import { useAuthToken } from '../hooks/stubs';
import { COLORS, FONTS } from '../constants/theme';
import { voiceService, type VoiceSearchResult } from '../services/voice.service';
import { useVoiceSearchStore } from '../store/voiceSearchStore';

type Phase = 'idle' | 'requesting' | 'listening' | 'processing' | 'results' | 'error';

const MAX_RECORDING_MS = 15000;
const VOICE_AVATAR = require('../../assets/images/creative-5.webp');

const COMPILING_STEPS = [
  { label: 'Understanding your symptoms', sub: 'Aura AI language model' },
  { label: 'Checking Ayurvedic specialties', sub: 'Care matching' },
  { label: 'Reviewing verified doctors', sub: 'Trusted specialists only' },
  { label: 'Preparing your recommendations', sub: 'Best care fit' },
];

const QUICK_SYMPTOMS = [
  'I have a fever',
  'I have a headache',
  'I have a cold and cough',
  'I have body and joint pain',
  'I have stomach pain and acidity',
];

function statusTitle(phase: Phase): string {
  switch (phase) {
    case 'requesting':
      return 'Preparing microphone';
    case 'listening':
      return 'Listening';
    case 'processing':
      return 'Finding your doctor';
    case 'results':
      return 'Doctor matches';
    case 'error':
      return 'Let’s try that again';
    default:
      return 'Voice search';
  }
}

function statusSubtitle(phase: Phase, durationMillis: number, error: string): string {
  if (phase === 'error') return error || 'Tap the mic to speak again, or choose a symptom below.';
  if (phase === 'listening') {
    const secs = Math.max(1, Math.round((durationMillis || 0) / 1000));
    return `${secs}s · Describe your symptoms, then tap stop`;
  }
  if (phase === 'requesting') return 'Allow microphone access to continue';
  if (phase === 'processing') return 'Matching your symptoms to verified specialists';
  if (phase === 'results') return 'Choose a specialist and book instantly';
  return 'Describe your symptoms in your own words';
}

export function VoiceSearchDialog() {
  const visible = useVoiceSearchStore((s) => s.visible);
  const closeStore = useVoiceSearchStore((s) => s.close);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const getToken = useAuthToken();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);

  const [phase, setPhase] = useState<Phase>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<VoiceSearchResult | null>(null);
  const [compileStep, setCompileStep] = useState(0);

  const phaseRef = useRef<Phase>('idle');
  const requestIdRef = useRef(0);
  const stopInFlightRef = useRef(false);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const updatePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearAutoStop = useCallback(() => {
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const clearCompileInterval = useCallback(() => {
    if (compileIntervalRef.current) {
      clearInterval(compileIntervalRef.current);
      compileIntervalRef.current = null;
    }
  }, []);

  const beginCompiling = useCallback(
    (intervalMs: number) => {
      setCompileStep(0);
      clearCompileInterval();
      compileIntervalRef.current = setInterval(() => {
        setCompileStep((prev) => (prev < COMPILING_STEPS.length - 1 ? prev + 1 : prev));
      }, intervalMs);
    },
    [clearCompileInterval],
  );

  const stopAndSearch = useCallback(async () => {
    if (stopInFlightRef.current) return;
    stopInFlightRef.current = true;
    const requestId = ++requestIdRef.current;

    clearAutoStop();
    updatePhase('processing');
    beginCompiling(700);

    try {
      if (recorder.isRecording) {
        await recorder.stop();
      }
      const uri = recorder.uri;

      if (!uri) {
        if (requestId === requestIdRef.current) {
          setErrorMsg("I couldn't hear anything. Please try again.");
          updatePhase('error');
        }
        return;
      }

      const data = await voiceService.search(uri, getToken);
      if (requestId !== requestIdRef.current) return;

      setResult(data);
      updatePhase('results');
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Voice search failed. Please check your connection and try again.',
      );
      updatePhase('error');
    } finally {
      if (requestId === requestIdRef.current) {
        clearCompileInterval();
      }
      stopInFlightRef.current = false;
    }
  }, [recorder, clearAutoStop, clearCompileInterval, beginCompiling, getToken, updatePhase]);

  const startListening = useCallback(async () => {
    if (
      phaseRef.current === 'requesting' ||
      phaseRef.current === 'listening' ||
      phaseRef.current === 'processing'
    ) {
      return;
    }

    stopInFlightRef.current = false;
    const requestId = ++requestIdRef.current;

    clearAutoStop();
    clearCompileInterval();
    setErrorMsg('');
    setResult(null);
    updatePhase('requesting');

    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (requestId !== requestIdRef.current) return;

      if (!permission.granted) {
        setErrorMsg('Microphone permission is required for voice search.');
        updatePhase('error');
        return;
      }

      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      if (requestId !== requestIdRef.current) {
        try {
          await recorder.stop();
        } catch {
          // The dialog was closed while the recorder was preparing.
        }
        return;
      }

      recorder.record();
      updatePhase('listening');
      autoStopRef.current = setTimeout(() => {
        void stopAndSearch();
      }, MAX_RECORDING_MS);
    } catch {
      if (requestId !== requestIdRef.current) return;
      setErrorMsg('Could not start the microphone. Please try again.');
      updatePhase('error');
    }
  }, [
    recorder,
    clearAutoStop,
    clearCompileInterval,
    stopAndSearch,
    updatePhase,
  ]);

  const startListeningRef = useRef(startListening);
  startListeningRef.current = startListening;

  useEffect(() => {
    if (!visible) return undefined;

    const timer = setTimeout(() => {
      void startListeningRef.current();
    }, 220);

    return () => {
      clearTimeout(timer);
    };
  }, [visible]);

  const handleClose = useCallback(() => {
    requestIdRef.current += 1;
    clearAutoStop();
    clearCompileInterval();
    stopInFlightRef.current = false;

    try {
      if (recorder.isRecording) {
        void recorder.stop().catch(() => {});
      }
    } catch {
      // The recorder was already released.
    }

    updatePhase('idle');
    setResult(null);
    setErrorMsg('');
    closeStore();
  }, [closeStore, recorder, clearAutoStop, clearCompileInterval, updatePhase]);

  const handleOpenDoctor = useCallback(
    (doctor: any) => {
      const did = doctor?.did ?? doctor?.id;
      handleClose();
      router.push((did ? `/book-appointment?did=${did}` : '/find-doctors') as any);
    },
    [handleClose, router],
  );

  const handleQuickSymptom = useCallback(
    async (symptom: string) => {
      const requestId = ++requestIdRef.current;

      clearAutoStop();
      stopInFlightRef.current = false;
      updatePhase('processing');
      beginCompiling(500);

      try {
        if (recorder.isRecording) {
          await recorder.stop();
        }
      } catch {
        // A manual symptom search does not need the recording.
      }

      try {
        const data = await voiceService.searchText(symptom, getToken);
        if (requestId !== requestIdRef.current) return;

        setErrorMsg('');
        setResult(data);
        updatePhase('results');
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not fetch doctors. Please try again.');
        updatePhase('error');
      } finally {
        if (requestId === requestIdRef.current) {
          clearCompileInterval();
        }
      }
    },
    [recorder, clearAutoStop, clearCompileInterval, beginCompiling, getToken, updatePhase],
  );

  const isListening = phase === 'listening';
  const isBusy = phase === 'requesting' || phase === 'processing';
  const isResults = phase === 'results';
  const isProcessing = phase === 'processing';
  const doctors = result?.doctors || [];
  const orbSize = isProcessing ? 104 : isResults ? 62 : 124;

  const quickSymptoms = (
    <View style={styles.quickSymptomSection}>
      <Text style={styles.quickSymptomHeader}>Common symptoms</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickPillsRow}
      >
        {QUICK_SYMPTOMS.map((symptom) => (
          <TouchableOpacity
            key={symptom}
            style={styles.quickPill}
            onPress={() => void handleQuickSymptom(symptom)}
            activeOpacity={0.75}
          >
            <Text style={styles.quickPillText}>{symptom}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <View style={styles.brandRow}>
                <Sparkles size={14} color={COLORS.primary} />
                <Text style={styles.brand}>Aura AI</Text>
              </View>
              <Text style={styles.headerTitle}>{statusTitle(phase)}</Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              style={styles.closeButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel="Close voice search"
            >
              <X size={20} color="#6B7280" />
            </TouchableOpacity>
          </View>

          <View style={[styles.orbWrap, { height: isResults ? 78 : 176 }]}>
            <ElevenLabsVoiceOrb
              size={orbSize}
              isListening={isListening || isProcessing}
              showModalCircleRings={!isResults}
              imageSource={VOICE_AVATAR}
            />
          </View>

          {isListening ? (
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Listening</Text>
            </View>
          ) : null}

          <Text style={styles.statusSubtitle}>
            {statusSubtitle(phase, recorderState.durationMillis, errorMsg)}
          </Text>

          {isProcessing && (
            <View style={styles.compilingContainer}>
              <View style={styles.compilingHeader}>
                <View style={styles.compilingBadge}>
                  <Sparkles size={15} color={COLORS.primary} />
                  <Text style={styles.compilingBadgeText}>Aura AI is thinking</Text>
                </View>
                <ActivityIndicator size="small" color={COLORS.primary} />
              </View>

              <View style={styles.stepperWrap}>
                {COMPILING_STEPS.map((step, idx) => {
                  const isDone = compileStep > idx;
                  const isCurrent = compileStep === idx;
                  return (
                    <View key={step.label} style={styles.stepRow}>
                      <View
                        style={[
                          styles.stepIndicator,
                          isDone && styles.stepIndicatorDone,
                          isCurrent && styles.stepIndicatorCurrent,
                        ]}
                      >
                        {isDone ? (
                          <Check size={13} color="#FFFFFF" />
                        ) : isCurrent ? (
                          <ActivityIndicator size={11} color="#FFFFFF" />
                        ) : (
                          <Text style={styles.stepNumText}>{idx + 1}</Text>
                        )}
                      </View>
                      <View style={styles.stepContent}>
                        <Text
                          style={[
                            styles.stepLabel,
                            (isDone || isCurrent) && styles.stepLabelActive,
                          ]}
                        >
                          {step.label}
                        </Text>
                        <Text style={styles.stepSubText}>{step.sub}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {isResults && result ? (
            <ScrollView
              style={styles.resultsScroll}
              contentContainerStyle={styles.resultsScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.transcriptCard}>
                <View style={styles.transcriptHeader}>
                  <Mic size={15} color={COLORS.primary} />
                  <Text style={styles.transcriptLabel}>You said</Text>
                </View>
                <Text style={styles.transcriptText}>{`"${result.transcript}"`}</Text>

                {result.reply ? (
                  <View style={styles.replyBox}>
                    <Sparkles size={14} color={COLORS.primary} />
                    <Text style={styles.replyText}>{result.reply}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.doctorsHeaderRow}>
                <View style={styles.doctorsHeaderLeft}>
                  <Star size={15} color={COLORS.primary} />
                  <Text style={styles.doctorsHeaderTitle}>
                    Recommended for you ({doctors.length})
                  </Text>
                </View>
                {doctors.length > 0 ? <Text style={styles.filterHint}>Tap to book</Text> : null}
              </View>

              {doctors.length > 0 ? (
                <View style={styles.doctorsList}>
                  {doctors.map((doctor, index) => (
                    <DoctorResultCard
                      key={doctor?.did ?? doctor?.id ?? index}
                      doctor={doctor}
                      onPress={handleOpenDoctor}
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.emptyContainer}>
                  <Search size={32} color="#9CA3AF" />
                  <Text style={styles.emptyText}>
                    No specialists matched that description. Try different symptoms.
                  </Text>
                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => void startListening()}
                  >
                    <Text style={styles.secondaryButtonText}>Try another search</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          ) : null}

          <View style={styles.controls}>
            {isListening ? (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => void stopAndSearch()}
                activeOpacity={0.85}
              >
                <Square size={17} color="#FFFFFF" fill="#FFFFFF" />
                <Text style={styles.primaryButtonText}>Stop and find doctors</Text>
              </TouchableOpacity>
            ) : isBusy ? null : (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => void startListening()}
                activeOpacity={0.85}
              >
                <Mic size={19} color="#FFFFFF" />
                <Text style={styles.primaryButtonText}>
                  {isResults ? 'Search again' : 'Tap to speak'}
                </Text>
              </TouchableOpacity>
            )}

            {!isBusy && !isResults ? quickSymptoms : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(3, 3, 21, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '94%',
    shadowColor: '#030315',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E7EB',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerText: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 44,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginBottom: 2,
  },
  brand: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: COLORS.primary,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 23,
    color: COLORS.text,
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  closeButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 22,
    marginBottom: 8,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.primary,
  },
  liveText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: COLORS.primary,
  },
  statusSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 18,
    marginTop: 2,
  },
  compilingContainer: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 18,
    padding: 16,
    marginTop: 14,
    borderWidth: 1,
    borderColor: 'rgba(4, 130, 86, 0.15)',
  },
  compilingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(4, 130, 86, 0.10)',
  },
  compilingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compilingBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: COLORS.primary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  stepperWrap: {
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepIndicator: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIndicatorCurrent: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  stepIndicatorDone: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  stepNumText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: '#9CA3AF',
  },
  stepContent: {
    flex: 1,
  },
  stepLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#9CA3AF',
  },
  stepLabelActive: {
    color: COLORS.text,
  },
  stepSubText: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#6B7280',
    marginTop: 1,
  },
  resultsScroll: {
    marginTop: 12,
    maxHeight: 390,
  },
  resultsScrollContent: {
    paddingBottom: 8,
    gap: 10,
  },
  transcriptCard: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  transcriptLabel: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    color: COLORS.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  transcriptText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.text,
    fontStyle: 'italic',
    lineHeight: 19,
  },
  replyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#D1FAE5',
  },
  replyText: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#05603A',
    lineHeight: 16,
  },
  doctorsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 2,
  },
  doctorsHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  doctorsHeaderTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.text,
  },
  filterHint: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#9CA3AF',
  },
  doctorsList: {
    gap: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  emptyText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
    lineHeight: 18,
  },
  controls: {
    marginTop: 12,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  secondaryButton: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
  },
  secondaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: COLORS.primary,
  },
  quickSymptomSection: {
    marginTop: 12,
  },
  quickSymptomHeader: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: '#6B7280',
    marginBottom: 7,
    marginLeft: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  quickPillsRow: {
    gap: 8,
    paddingRight: 8,
  },
  quickPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  quickPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.primary,
  },
});

export default VoiceSearchDialog;
