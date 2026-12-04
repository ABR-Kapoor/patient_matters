'use client';

import { useState } from 'react';
import {
    AlertCircle,
    AtSign,
    BellRing,
    CheckCircle2,
    Image as ImageIcon,
    Layers,
    Link2,
    Loader2,
    Send,
    Users,
} from 'lucide-react';

const DEFAULT_IMAGE = 'https://www.aurasutra.org/icons/icon-512x512.png';
const inputCls = 'w-full rounded-xl border border-[#d6e4de] bg-white px-4 py-3 text-sm text-[#13322b] outline-none transition focus:border-[#2f8f6b] focus:ring-2 focus:ring-[#2f8f6b]/15';
const labelCls = 'mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[#5f736c]';

function previewImageUrl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return DEFAULT_IMAGE;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
    } catch {
        return DEFAULT_IMAGE;
    }
    return DEFAULT_IMAGE;
}

type TargetType = 'user' | 'role' | 'all';

interface SendResult {
    success: boolean;
    runId?: string;
    sent?: number;
    failed?: number;
    errors?: Array<{ uid: string; role: string; error: string }>;
    error?: string;
}

const targetOptions: Array<{ value: TargetType; label: string; icon: typeof Users }> = [
    { value: 'user', label: 'Email or UID', icon: AtSign },
    { value: 'role', label: 'Role', icon: Users },
    { value: 'all', label: 'All devices', icon: Layers },
];

export default function AdminPushForm({ adminEmail }: { adminEmail: string }) {
    const [targetType, setTargetType] = useState<TargetType>('role');
    const [target, setTarget] = useState('patient');
    const [title, setTitle] = useState('Aurasutra');
    const [body, setBody] = useState('Hello from aurasutra');
    const [imageUrl, setImageUrl] = useState(DEFAULT_IMAGE);
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<SendResult | null>(null);

    const previewImage = previewImageUrl(imageUrl);

    const targetLabel = targetType === 'user'
        ? 'Email or UID'
        : targetType === 'role'
            ? 'Role'
            : 'Audience';

    const targetValue = targetType === 'all' ? 'All registered devices' : target || 'Not selected';
    const channelLabel = targetType === 'role' && target === 'doctor'
        ? 'doctor-updates-v2'
        : targetType === 'all'
            ? 'patient + doctor channels'
            : target.includes('@')
                ? 'matched user channel'
                : 'matched user channel';

    function changeTargetType(next: TargetType) {
        setTargetType(next);
        setTarget(next === 'role' ? 'patient' : '');
        setResult(null);
    }

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        setLoading(true);
        setResult(null);

        const resolvedTargetType = targetType === 'user'
            ? (target.includes('@') ? 'email' : 'uid')
            : targetType;

        try {
            const response = await fetch('/api/admin/push', {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    targetType: resolvedTargetType,
                    target: targetType === 'all' ? undefined : target,
                    title,
                    body,
                    imageUrl: previewImage,
                    url,
                }),
            });
            const data: SendResult = await response.json();
            setResult(data);
        } catch (error) {
            setResult({ success: false, error: error instanceof Error ? error.message : 'Request failed' });
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <form onSubmit={submit} className="card-base space-y-6 p-6 sm:p-8">
                <div>
                    <p className={labelCls}>Audience</p>
                    <div className="grid gap-3 sm:grid-cols-3">
                        {targetOptions.map((option) => {
                            const Icon = option.icon;
                            const active = targetType === option.value;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => changeTargetType(option.value)}
                                    className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${active ? 'border-[#2f8f6b] bg-[#eaf5ef] text-[#04704b]' : 'border-[#d6e4de] bg-white text-[#5f736c] hover:border-[#9fc7b5]'}`}
                                >
                                    <Icon size={18} />
                                    <span className="font-semibold">{option.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                        <span className={labelCls}>{targetLabel}</span>
                        <input
                            className={inputCls}
                            value={target}
                            disabled={targetType === 'all'}
                            onChange={(event) => {
                                setTarget(event.target.value);
                                setResult(null);
                            }}
                            placeholder={targetType === 'user' ? 'user@example.com or UID' : 'patient or doctor'}
                            required={targetType !== 'all'}
                        />
                    </label>

                    {targetType === 'role' && (
                        <div className="flex items-end gap-2">
                            {['patient', 'doctor'].map((role) => (
                                <button
                                    key={role}
                                    type="button"
                                    onClick={() => setTarget(role)}
                                    className={`flex-1 rounded-xl border px-4 py-3 text-sm font-semibold capitalize transition ${target === role ? 'border-[#2f8f6b] bg-[#eaf5ef] text-[#04704b]' : 'border-[#d6e4de] bg-white text-[#5f736c]'}`}
                                >
                                    {role}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <label className="block">
                    <span className={labelCls}>Title</span>
                    <input
                        className={inputCls}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        maxLength={120}
                        required
                    />
                    <span className="mt-1 block text-right text-xs text-[#8b9b95]">{title.length}/120</span>
                </label>

                <label className="block">
                    <span className={labelCls}>Message</span>
                    <textarea
                        className={`${inputCls} min-h-28 resize-y`}
                        value={body}
                        onChange={(event) => setBody(event.target.value)}
                        maxLength={500}
                        required
                    />
                    <span className="mt-1 block text-right text-xs text-[#8b9b95]">{body.length}/500</span>
                </label>

                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                        <span className={labelCls}>
                            <ImageIcon size={12} className="mr-1 inline" />
                            Image URL (push + in-app)
                        </span>
                        <input
                            className={inputCls}
                            placeholder={DEFAULT_IMAGE}
                            value={imageUrl}
                            onChange={(event) => setImageUrl(event.target.value)}
                        />
                    </label>

                    <label className="block">
                        <span className={labelCls}>
                            <Link2 size={12} className="mr-1 inline" />
                            Tap URL (optional)
                        </span>
                        <input
                            className={inputCls}
                            value={url}
                            onChange={(event) => setUrl(event.target.value)}
                            placeholder="/dashboard/notifications"
                        />
                    </label>
                </div>

                <button
                    type="submit"
                    disabled={loading || (targetType !== 'all' && !target)}
                    className="btn-primary inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    {loading ? 'Sending…' : 'Send push'}
                </button>

                {result && (
                    <div className={`rounded-xl border p-4 text-sm ${result.success ? 'border-[#b7d8c9] bg-[#f1f8f4] text-[#1d5a45]' : 'border-[#f0c9c3] bg-[#fff4f2] text-[#8a2d22]'}`}>
                        <div className="flex items-start gap-2">
                            {result.success ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                            <div>
                                <p className="font-semibold">
                                    {result.success
                                        ? `Sent to ${result.sent || 0} device(s).`
                                        : result.error || `Sent to ${result.sent || 0}, ${result.failed || 0} failed.`}
                                </p>
                                {result.runId && <p className="mt-1 text-xs opacity-80">Run {result.runId}</p>}
                            </div>
                        </div>
                        {result.errors && result.errors.length > 0 && (
                            <ul className="mt-3 list-inside list-disc space-y-1 text-xs">
                                {result.errors.map((error) => (
                                    <li key={error.uid}>{error.role}: {error.error}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </form>

            <aside className="space-y-5">
                <div className="card-base p-5">
                    <p className={labelCls}>Live preview</p>
                    <div className="rounded-2xl border border-[#dde7e2] bg-white p-4 shadow-sm">
                        <div className="flex gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2f8f6b] text-white shadow-sm">
                                <ImageIcon size={20} />
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#13322b]">{title || 'Title'}</p>
                                <p className="mt-1 line-clamp-3 text-xs text-[#5f736c]">{body || 'Message'}</p>
                            </div>
                        </div>
                        <div
                            role="img"
                            aria-label="Notification image preview"
                            className="mt-3 h-40 rounded-xl border border-[#dde7e2] bg-[#f4f7f5]"
                            style={{
                                backgroundImage: `url(${JSON.stringify(previewImage)}), linear-gradient(135deg, #f3f7f5, #e6efea)`,
                                backgroundPosition: 'center',
                                backgroundSize: 'cover',
                            }}
                        />
                        <p className="mt-2 break-all text-[11px] text-[#8b9b95]">{previewImage}</p>
                    </div>
                </div>

                <div className="card-base space-y-3 p-5 text-sm">
                    <div className="flex items-center gap-2 font-semibold text-[#13322b]">
                        <BellRing size={16} />
                        Delivery summary
                    </div>
                    <div className="flex justify-between gap-3">
                        <span className="text-[#7b8d87]">Target</span>
                        <span className="truncate text-right font-medium">{targetValue}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                        <span className="text-[#7b8d87]">Channel</span>
                        <span className="truncate text-right font-medium">{channelLabel}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                        <span className="text-[#7b8d87]">Tap URL</span>
                        <span className="truncate text-right font-medium">{url || 'Default'}</span>
                    </div>
                    <div className="border-t border-[#e6eeea] pt-3 text-xs text-[#8b9b95]">
                        Image URLs are sent with the push and shown when the notification is expanded. Leave blank for the Aurasutra logo.
                    </div>
                    {adminEmail && <div className="text-xs text-[#8b9b95]">Sender: {adminEmail}</div>}
                </div>
            </aside>
        </div>
    );
}
