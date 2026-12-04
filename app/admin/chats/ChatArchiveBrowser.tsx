'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertCircle,
    Archive,
    Calendar,
    Check,
    Clock,
    Copy,
    FileText,
    Loader2,
    MessageSquare,
    Search,
    ShieldCheck,
    Stethoscope,
    User,
} from 'lucide-react';

type ChatSummary = {
    chat_id: string;
    pid: string;
    did: string;
    patient_name: string | null;
    doctor_name: string | null;
    patient_email: string | null;
    doctor_email: string | null;
    batch_count: number;
    total_messages: number;
    total_prescriptions: number;
    last_activity_at: string | null;
};

type ArchiveMessage = {
    message_id: string;
    appointment_id: string | null;
    sender_uid: string;
    sender_role: 'patient' | 'doctor' | string;
    sender_name: string | null;
    content: string;
    media_url: string | null;
    created_at: string;
    read_at: string | null;
    appointment_date: string | null;
    appointment_time: string | null;
    appointment_status: string | null;
};

type ArchivePrescription = {
    prescription_id: string;
    aid: string | null;
    diagnosis: string | null;
    symptoms: string[] | null;
    medicines: unknown;
    instructions: string | null;
    diet_advice: string | null;
    follow_up_date: string | null;
    follow_up_notes: string | null;
    sent_at: string | null;
    created_at: string | null;
};

type ArchiveBatch = {
    batch_id: string;
    chat_id: string;
    batch_number: number;
    aid: string | null;
    pid: string;
    did: string;
    patient_name: string | null;
    doctor_name: string | null;
    transcript: ArchiveMessage[];
    prescriptions: ArchivePrescription[];
    message_count: number;
    first_message_at: string | null;
    last_message_at: string | null;
    first_archived_at: string;
    finalized_at: string | null;
    purged_at: string | null;
    created_at: string;
    updated_at: string;
};

type ChatDetail = {
    chat: {
        chat_id: string;
        pid: string;
        did: string;
        created_at: string;
        patient_name: string | null;
        doctor_name: string | null;
        patient_email: string | null;
        doctor_email: string | null;
    };
    batches: ArchiveBatch[];
};

function asArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

function formatDate(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatJson(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function CopyId({ value }: { value: string }) {
    const [copied, setCopied] = useState(false);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    };

    return (
        <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#5f736c] transition hover:bg-[#eef5f1] hover:text-[#04704b]"
            title="Copy id"
        >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            {copied ? 'Copied' : 'Copy'}
        </button>
    );
}

function IdRow({ label, value }: { label: string; value: string | null | undefined }) {
    return (
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eef3f0] py-2 last:border-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">{label}</span>
            <span className="flex min-w-0 items-center gap-1">
                <code className="break-all text-right font-mono text-[11px] text-[#13322b]">{value || '—'}</code>
                {value ? <CopyId value={value} /> : null}
            </span>
        </div>
    );
}

export default function ChatArchiveBrowser() {
    const [chats, setChats] = useState<ChatSummary[]>([]);
    const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
    const [detail, setDetail] = useState<ChatDetail | null>(null);
    const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<'conversation' | 'prescriptions'>('conversation');
    const [loadingList, setLoadingList] = useState(true);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [error, setError] = useState('');

    const fetchChats = useCallback(async (search: string) => {
        setLoadingList(true);
        setError('');
        try {
            const params = new URLSearchParams();
            if (search.trim()) params.set('q', search.trim());
            const res = await fetch(`/api/admin/chats?${params.toString()}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok || !data?.success) {
                throw new Error(data?.message || data?.error || 'Failed to load archived chats');
            }
            const nextChats: ChatSummary[] = Array.isArray(data.chats) ? data.chats : [];
            setChats(nextChats);
            setSelectedChatId((current) => {
                if (current && nextChats.some((chat) => chat.chat_id === current)) return current;
                return nextChats[0]?.chat_id ?? null;
            });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load archived chats');
        } finally {
            setLoadingList(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchChats(query);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [fetchChats, query]);

    useEffect(() => {
        if (!selectedChatId) {
            setDetail(null);
            return;
        }

        let cancelled = false;
        setLoadingDetail(true);
        setError('');

        void (async () => {
            try {
                const res = await fetch(`/api/admin/chats/${selectedChatId}`, { cache: 'no-store' });
                const data = await res.json();
                if (!res.ok || !data?.success) {
                    throw new Error(data?.message || data?.error || 'Failed to load archived conversation');
                }
                if (!cancelled) {
                    setDetail({ chat: data.chat, batches: Array.isArray(data.batches) ? data.batches : [] });
                    setSelectedBatchId((current) => {
                        const batches: ArchiveBatch[] = Array.isArray(data.batches) ? data.batches : [];
                        if (current && batches.some((batch) => batch.batch_id === current)) return current;
                        return batches[0]?.batch_id ?? null;
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Failed to load archived conversation');
                }
            } finally {
                if (!cancelled) setLoadingDetail(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [selectedChatId]);

    const activeBatch = useMemo(() => {
        if (!detail?.batches.length) return null;
        return detail.batches.find((batch) => batch.batch_id === selectedBatchId) || detail.batches[0];
    }, [detail, selectedBatchId]);

    const transcript = asArray<ArchiveMessage>(activeBatch?.transcript);
    const prescriptions = asArray<ArchivePrescription>(activeBatch?.prescriptions);
    const prescriptionIds = prescriptions
        .map((prescription) => prescription.prescription_id)
        .filter(Boolean);

    const selectChat = (chatId: string) => {
        setSelectedChatId(chatId);
        setSelectedBatchId(null);
        setTab('conversation');
    };

    const selectBatch = (batchId: string) => {
        setSelectedBatchId(batchId);
        setTab('conversation');
    };

    return (
        <div className="mx-auto w-full max-w-7xl">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#04704b]">Admin console</p>
                    <h1 className="headline-lg mt-2">Chat archive</h1>
                    <p className="body-md mt-2 max-w-2xl text-[#5f736c]">
                        Read-only consultation transcripts and prescriptions. Patient and doctor apps can no longer
                        open an archived visit.
                    </p>
                </div>
                <div className="flex items-center gap-2 rounded-full border border-[#cfe4d8] bg-[#eaf5ef] px-3 py-2 text-xs font-semibold text-[#04704b]">
                    <ShieldCheck size={15} />
                    Admin only
                </div>
            </div>

            {error ? (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#f4c7c7] bg-[#fff5f5] px-4 py-3 text-sm text-[#a12a2a]">
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                </div>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
                <aside className="rounded-3xl border border-[#dde7e2] bg-white p-3 shadow-sm">
                    <div className="relative">
                        <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-[#7b8d87]" />
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Search patient, doctor, email, chat id"
                            className="w-full rounded-xl border border-[#d6e4de] bg-[#f9fbfa] py-2.5 pl-9 pr-3 text-sm text-[#13322b] outline-none transition focus:border-[#2f8f6b] focus:ring-2 focus:ring-[#2f8f6b]/15"
                        />
                    </div>

                    <div className="mt-3 max-h-[calc(100vh-19rem)] space-y-2 overflow-y-auto pr-1">
                        {loadingList ? (
                            <div className="flex items-center justify-center gap-2 py-10 text-sm text-[#7b8d87]">
                                <Loader2 size={16} className="animate-spin" />
                                Loading archives
                            </div>
                        ) : chats.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-[#dde7e2] px-4 py-10 text-center">
                                <Archive size={24} className="mx-auto text-[#9aada6]" />
                                <p className="mt-3 text-sm font-semibold text-[#13322b]">No archived chats</p>
                                <p className="mt-1 text-xs text-[#7b8d87]">
                                    Archives appear after a prescription is sent or a visit is completed.
                                </p>
                            </div>
                        ) : (
                            chats.map((chat) => {
                                const active = chat.chat_id === selectedChatId;
                                return (
                                    <button
                                        key={chat.chat_id}
                                        type="button"
                                        onClick={() => selectChat(chat.chat_id)}
                                        className={`w-full rounded-2xl border p-3 text-left transition ${
                                            active
                                                ? 'border-[#2f8f6b] bg-[#f1f8f4]'
                                                : 'border-[#e6eeea] bg-white hover:border-[#b9d3c8] hover:bg-[#f8fbf9]'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-[#13322b]">
                                                    {chat.patient_name || 'Unknown patient'}
                                                </p>
                                                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[#5f736c]">
                                                    <Stethoscope size={12} />
                                                    {chat.doctor_name || 'Unknown doctor'}
                                                </p>
                                            </div>
                                            <span className="shrink-0 rounded-full bg-[#eaf5ef] px-2 py-1 text-[10px] font-semibold text-[#04704b]">
                                                {chat.batch_count} visit{chat.batch_count === 1 ? '' : 's'}
                                            </span>
                                        </div>
                                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#7b8d87]">
                                            <span className="flex items-center gap-1">
                                                <MessageSquare size={11} /> {chat.total_messages}
                                            </span>
                                            <span className="flex items-center gap-1">
                                                <FileText size={11} /> {chat.total_prescriptions}
                                            </span>
                                            <span className="flex items-center gap-1">
                                                <Clock size={11} /> {formatDate(chat.last_activity_at)}
                                            </span>
                                        </div>
                                        <code className="mt-2 block truncate font-mono text-[10px] text-[#9aada6]">
                                            {chat.chat_id}
                                        </code>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                <section className="min-w-0 rounded-3xl border border-[#dde7e2] bg-white shadow-sm">
                    {loadingDetail ? (
                        <div className="flex min-h-[420px] items-center justify-center gap-2 text-sm text-[#7b8d87]">
                            <Loader2 size={18} className="animate-spin" />
                            Loading conversation
                        </div>
                    ) : !detail || !activeBatch ? (
                        <div className="flex min-h-[420px] flex-col items-center justify-center px-6 text-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eaf5ef] text-[#04704b]">
                                <Archive size={26} />
                            </div>
                            <p className="mt-4 text-sm font-semibold text-[#13322b]">Select an archived chat</p>
                            <p className="mt-1 max-w-sm text-xs text-[#7b8d87]">
                                Choose a patient and doctor on the left to read their visit transcripts and prescriptions.
                            </p>
                        </div>
                    ) : (
                        <div>
                            <div className="border-b border-[#e6eeea] px-5 py-5 sm:px-6">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7b8d87]">
                                            Patient / Doctor
                                        </p>
                                        <h2 className="mt-1 text-xl font-bold text-[#13322b]">
                                            {detail.chat.patient_name || activeBatch.patient_name || 'Unknown patient'}
                                        </h2>
                                        <p className="mt-1 flex items-center gap-1.5 text-sm text-[#5f736c]">
                                            <Stethoscope size={15} />
                                            {detail.chat.doctor_name || activeBatch.doctor_name || 'Unknown doctor'}
                                        </p>
                                    </div>
                                    <div className="rounded-2xl border border-[#e6eeea] bg-[#f9fbfa] px-3 py-2 text-right">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7b8d87]">
                                            Visits
                                        </p>
                                        <p className="text-lg font-bold text-[#13322b]">{detail.batches.length}</p>
                                    </div>
                                </div>

                                <div className="mt-4 grid gap-x-6 sm:grid-cols-2">
                                    <IdRow label="Chat ID" value={detail.chat.chat_id} />
                                    <IdRow label="Patient ID" value={detail.chat.pid} />
                                    <IdRow label="Doctor ID" value={detail.chat.did} />
                                    <IdRow label="Patient email" value={detail.chat.patient_email || '—'} />
                                    <IdRow label="Doctor email" value={detail.chat.doctor_email || '—'} />
                                </div>
                            </div>

                            <div className="border-b border-[#e6eeea] px-5 py-4 sm:px-6">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7b8d87]">
                                        Visit batches
                                    </span>
                                    {detail.batches.map((batch) => {
                                        const active = batch.batch_id === activeBatch.batch_id;
                                        return (
                                            <button
                                                key={batch.batch_id}
                                                type="button"
                                                onClick={() => selectBatch(batch.batch_id)}
                                                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                                                    active
                                                        ? 'border-[#048256] bg-[#048256] text-white'
                                                        : 'border-[#dde7e2] bg-white text-[#5f736c] hover:border-[#b9d3c8]'
                                                }`}
                                            >
                                                Visit {batch.batch_number}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="mt-4 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                                    <IdRow label="Batch ID" value={activeBatch.batch_id} />
                                    <IdRow label="Batch number" value={String(activeBatch.batch_number)} />
                                    <IdRow label="Appointment ID" value={activeBatch.aid} />
                                    <IdRow
                                        label="Prescription IDs"
                                        value={prescriptionIds.length ? prescriptionIds.join(', ') : '—'}
                                    />
                                    <IdRow label="Messages" value={String(activeBatch.message_count)} />
                                    <IdRow label="First message" value={formatDate(activeBatch.first_message_at)} />
                                    <IdRow label="Last message" value={formatDate(activeBatch.last_message_at)} />
                                    <IdRow label="Archived" value={formatDate(activeBatch.first_archived_at)} />
                                    <IdRow label="Finalized" value={formatDate(activeBatch.finalized_at)} />
                                    <IdRow label="Purged" value={formatDate(activeBatch.purged_at)} />
                                </div>
                            </div>

                            <div className="flex items-center gap-2 border-b border-[#e6eeea] px-5 py-3 sm:px-6">
                                <button
                                    type="button"
                                    onClick={() => setTab('conversation')}
                                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                        tab === 'conversation'
                                            ? 'bg-[#eaf5ef] text-[#04704b]'
                                            : 'text-[#5f736c] hover:bg-[#f6f9f7]'
                                    }`}
                                >
                                    <MessageSquare size={14} />
                                    Conversation
                                    <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px]">
                                        {transcript.length}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTab('prescriptions')}
                                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                        tab === 'prescriptions'
                                            ? 'bg-[#eaf5ef] text-[#04704b]'
                                            : 'text-[#5f736c] hover:bg-[#f6f9f7]'
                                    }`}
                                >
                                    <FileText size={14} />
                                    Prescriptions
                                    <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px]">
                                        {prescriptions.length}
                                    </span>
                                </button>
                            </div>

                            {tab === 'conversation' ? (
                                <div className="max-h-[calc(100vh-24rem)] space-y-4 overflow-y-auto bg-[#f9fbfa] px-5 py-5 sm:px-6">
                                    {transcript.length === 0 ? (
                                        <div className="rounded-2xl border border-dashed border-[#dde7e2] bg-white px-4 py-10 text-center">
                                            <MessageSquare size={24} className="mx-auto text-[#9aada6]" />
                                            <p className="mt-3 text-sm font-semibold text-[#13322b]">
                                                No chat messages
                                            </p>
                                            <p className="mt-1 text-xs text-[#7b8d87]">
                                                This visit was archived without any chat messages.
                                            </p>
                                        </div>
                                    ) : (
                                        transcript.map((message) => {
                                            const isDoctor = message.sender_role === 'doctor';
                                            return (
                                                <div
                                                    key={message.message_id}
                                                    className={`flex ${isDoctor ? 'justify-end' : 'justify-start'}`}
                                                >
                                                    <div
                                                        className={`max-w-[85%] rounded-2xl border px-4 py-3 shadow-sm ${
                                                            isDoctor
                                                                ? 'border-[#cfe4d8] bg-[#eaf5ef]'
                                                                : 'border-[#e6eeea] bg-white'
                                                        }`}
                                                    >
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="flex items-center gap-1 text-[11px] font-semibold text-[#04704b]">
                                                                {isDoctor ? <Stethoscope size={12} /> : <User size={12} />}
                                                                {message.sender_name ||
                                                                    (isDoctor ? 'Doctor' : 'Patient')}
                                                            </span>
                                                            <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-[#7b8d87]">
                                                                {message.sender_role}
                                                            </span>
                                                            <span className="text-[10px] text-[#7b8d87]">
                                                                {formatDate(message.created_at)}
                                                            </span>
                                                        </div>
                                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[#13322b]">
                                                            {message.content || '—'}
                                                        </p>
                                                        {message.media_url ? (
                                                            <a
                                                                href={message.media_url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="mt-2 inline-block text-xs font-semibold text-[#04704b] underline underline-offset-2"
                                                            >
                                                                View attachment
                                                            </a>
                                                        ) : null}
                                                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#dce9e3] pt-2">
                                                            <code className="break-all font-mono text-[10px] text-[#7b8d87]">
                                                                {message.message_id}
                                                            </code>
                                                            <CopyId value={message.message_id} />
                                                            {message.appointment_id ? (
                                                                <span className="flex items-center gap-1 text-[10px] text-[#7b8d87]">
                                                                    <Calendar size={10} />
                                                                    {message.appointment_id}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            ) : (
                                <div className="max-h-[calc(100vh-24rem)] space-y-4 overflow-y-auto bg-[#f9fbfa] px-5 py-5 sm:px-6">
                                    {prescriptions.length === 0 ? (
                                        <div className="rounded-2xl border border-dashed border-[#dde7e2] bg-white px-4 py-10 text-center">
                                            <FileText size={24} className="mx-auto text-[#9aada6]" />
                                            <p className="mt-3 text-sm font-semibold text-[#13322b]">
                                                No prescriptions
                                            </p>
                                            <p className="mt-1 text-xs text-[#7b8d87]">
                                                No sent prescription is attached to this visit batch.
                                            </p>
                                        </div>
                                    ) : (
                                        prescriptions.map((prescription) => (
                                            <div
                                                key={prescription.prescription_id}
                                                className="rounded-2xl border border-[#dde7e2] bg-white p-4 shadow-sm"
                                            >
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <div>
                                                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7b8d87]">
                                                            Prescription
                                                        </p>
                                                        <div className="mt-1 flex items-center gap-1">
                                                            <code className="break-all font-mono text-[11px] text-[#13322b]">
                                                                {prescription.prescription_id}
                                                            </code>
                                                            <CopyId value={prescription.prescription_id} />
                                                        </div>
                                                    </div>
                                                    <span className="rounded-full bg-[#eaf5ef] px-2 py-1 text-[10px] font-semibold text-[#04704b]">
                                                        Sent {formatDate(prescription.sent_at)}
                                                    </span>
                                                </div>

                                                <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
                                                    <IdRow label="Appointment ID" value={prescription.aid} />
                                                    <IdRow label="Follow-up" value={prescription.follow_up_date || '—'} />
                                                </div>

                                                <div className="mt-3 space-y-3">
                                                    <div>
                                                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                            Diagnosis
                                                        </p>
                                                        <p className="mt-1 whitespace-pre-wrap text-sm text-[#13322b]">
                                                            {prescription.diagnosis || '—'}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                            Symptoms
                                                        </p>
                                                        <div className="mt-1 flex flex-wrap gap-1.5">
                                                            {asArray<string>(prescription.symptoms).length ? (
                                                                asArray<string>(prescription.symptoms).map(
                                                                    (symptom, index) => (
                                                                        <span
                                                                            key={`${symptom}-${index}`}
                                                                            className="rounded-full bg-[#f1f5f3] px-2 py-1 text-[11px] text-[#5f736c]"
                                                                        >
                                                                            {symptom}
                                                                        </span>
                                                                    ),
                                                                )
                                                            ) : (
                                                                <span className="text-sm text-[#7b8d87]">—</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                            Medicines
                                                        </p>
                                                        <pre className="mt-1 max-h-72 overflow-auto rounded-xl bg-[#f9fbfa] p-3 font-mono text-[11px] leading-5 text-[#13322b]">
                                                            {formatJson(prescription.medicines)}
                                                        </pre>
                                                    </div>
                                                    <div className="grid gap-3 sm:grid-cols-2">
                                                        <div>
                                                            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                                Instructions
                                                            </p>
                                                            <p className="mt-1 whitespace-pre-wrap text-sm text-[#13322b]">
                                                                {prescription.instructions || '—'}
                                                            </p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                                Diet advice
                                                            </p>
                                                            <p className="mt-1 whitespace-pre-wrap text-sm text-[#13322b]">
                                                                {prescription.diet_advice || '—'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    {prescription.follow_up_notes ? (
                                                        <div>
                                                            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7b8d87]">
                                                                Follow-up notes
                                                            </p>
                                                            <p className="mt-1 whitespace-pre-wrap text-sm text-[#13322b]">
                                                                {prescription.follow_up_notes}
                                                            </p>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
