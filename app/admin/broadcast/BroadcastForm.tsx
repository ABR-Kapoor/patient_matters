'use client';

import { useState } from 'react';
import Image from 'next/image';
import toast from 'react-hot-toast';
import {
    AlertCircle,
    CheckCircle2,
    Image as ImageIcon,
    Layers,
    Loader2,
    Send,
    Stethoscope,
    Users,
} from 'lucide-react';

const DEFAULT_IMAGE = 'https://www.aurasutra.org/icons/icon-512x512.png';

type Audience = 'patients_and_doctors' | 'patient' | 'doctor';

interface SendResult {
    success: boolean;
    runId?: string;
    sent?: number;
    failed?: number;
    error?: string;
}

const audiences: Array<{ id: Audience; label: string; hint: string; icon: typeof Users }> = [
    { id: 'patients_and_doctors', label: 'Patients + doctors', hint: 'One send to both groups', icon: Layers },
    { id: 'patient', label: 'Patients only', hint: 'All registered patients', icon: Users },
    { id: 'doctor', label: 'Doctors only', hint: 'All registered doctors', icon: Stethoscope },
];

const inputCls = 'w-full rounded-xl border border-[#d6e4de] bg-white px-4 py-3 text-sm text-[#13322b] outline-none transition focus:border-[#2f8f6b] focus:ring-2 focus:ring-[#2f8f6b]/15';
const labelCls = 'mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[#5f736c]';

export default function BroadcastForm({ adminEmail }: { adminEmail: string }) {
    const [audience, setAudience] = useState<Audience>('patients_and_doctors');
    const [title, setTitle] = useState('Aurasutra');
    const [body, setBody] = useState('Hello from aurasutra');
    const [imageUrl, setImageUrl] = useState(DEFAULT_IMAGE);
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<SendResult | null>(null);

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        setLoading(true);
        setResult(null);

        const payload = audience === 'patients_and_doctors'
            ? { targetType: audience, title, body, imageUrl, url }
            : { targetType: 'role', target: audience, title, body, imageUrl, url };

        try {
            const response = await fetch('/api/admin/push', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data: SendResult = await response.json();
            setResult(data);
            if (data.success) toast.success(`Sent to ${data.sent ?? 0} users`);
            else toast.error(data.error || 'Broadcast failed');
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Request failed';
            setResult({ success: false, error: message });
            toast.error(message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6">
            <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#04704b]">Admin broadcast</p>
                <h1 className="mt-2 text-2xl font-bold text-[#13322b] sm:text-3xl">Send to all patients and doctors</h1>
                <p className="mt-2 text-sm text-[#5f736c]">Signed in as {adminEmail}</p>
            </div>

            <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
                <div className="card-base space-y-5 p-6">
                    <div>
                        <p className={labelCls}>Audience</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            {audiences.map((item) => {
                                const Icon = item.icon;
                                const active = audience === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setAudience(item.id)}
                                        className={`rounded-xl border p-4 text-left transition ${active
                                            ? 'border-[#048256] bg-[#eaf5ef] text-[#04704b]'
                                            : 'border-[#dde7e2] bg-white text-[#5f736c] hover:border-[#9dbfb0]'}`}
                                    >
                                        <Icon size={18} />
                                        <p className="mt-3 text-sm font-semibold text-[#13322b]">{item.label}</p>
                                        <p className="mt-1 text-xs">{item.hint}</p>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <label className={labelCls} htmlFor="broadcast-title">Title</label>
                        <input
                            id="broadcast-title"
                            className={inputCls}
                            maxLength={120}
                            required
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                        />
                    </div>

                    <div>
                        <label className={labelCls} htmlFor="broadcast-body">Message</label>
                        <textarea
                            id="broadcast-body"
                            className={`${inputCls} min-h-28 resize-y`}
                            maxLength={500}
                            required
                            value={body}
                            onChange={(event) => setBody(event.target.value)}
                        />
                    </div>

                    <div>
                        <label className={labelCls} htmlFor="broadcast-url">Tap URL (optional)</label>
                        <input
                            id="broadcast-url"
                            className={inputCls}
                            placeholder="/dashboard/notifications"
                            value={url}
                            onChange={(event) => setUrl(event.target.value)}
                        />
                    </div>

                    <div>
                        <label className={labelCls} htmlFor="broadcast-image">Image URL (in-app)</label>
                        <input
                            id="broadcast-image"
                            className={inputCls}
                            value={imageUrl}
                            onChange={(event) => setImageUrl(event.target.value)}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#048256] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#036c48] disabled:opacity-60"
                    >
                        {loading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                        {loading ? 'Sending...' : 'Send broadcast'}
                    </button>
                </div>

                <div className="space-y-6">
                    <div className="card-base p-6">
                        <p className={labelCls}>Live preview</p>
                        <div className="rounded-2xl border border-[#dde7e2] bg-white p-4 shadow-sm">
                            <div className="flex gap-3">
                                <Image
                                    src="/icons/icon-192x192.png"
                                    alt="Aurasutra app icon"
                                    width={40}
                                    height={40}
                                    className="h-10 w-10 shrink-0 rounded-xl object-cover"
                                />
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[#13322b]">{title || 'Title'}</p>
                                    <p className="mt-1 line-clamp-3 text-xs text-[#5f736c]">{body || 'Message'}</p>
                                </div>
                            </div>
                            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#7b8d87]">
                                <ImageIcon size={13} />
                                Expanded notifications use the app icon
                            </p>
                        </div>
                    </div>

                    {result && (
                        <div className={`rounded-2xl border p-5 ${result.success ? 'border-[#b7e1cd] bg-[#f0faf5]' : 'border-[#f0c9c3] bg-[#fff4f2]'}`}>
                            <p className={`flex items-center gap-2 text-sm font-semibold ${result.success ? 'text-[#04704b]' : 'text-[#8a2d22]'}`}>
                                {result.success ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                                {result.success ? 'Broadcast delivered' : 'Broadcast failed'}
                            </p>
                            <p className="mt-2 text-sm text-[#5f736c]">
                                Sent: <strong>{result.sent ?? 0}</strong> · Failed: <strong>{result.failed ?? 0}</strong>
                            </p>
                            {result.error && <p className="mt-2 text-xs text-[#8a2d22]">{result.error}</p>}
                            {result.runId && <p className="mt-2 break-all text-[11px] text-[#7b8d87]">Run {result.runId}</p>}
                        </div>
                    )}
                </div>
            </form>
        </div>
    );
}
