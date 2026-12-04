import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import sql from '@/lib/db';
import { requireAdminSession } from '@/lib/adminAuth';
import {
    DOCTOR_PUSH_CHANNEL,
    notifyOnce,
    NOTIFICATION_URLS,
    PATIENT_PUSH_CHANNEL,
} from '@/lib/shared/notifications/inApp';

export const dynamic = 'force-dynamic';

const DEFAULT_IMAGE = 'https://www.aurasutra.org/icons/icon-512x512.png';
const TARGET_TYPES = new Set(['email', 'uid', 'role', 'all', 'patients_and_doctors']);
const TARGET_ROLES = new Set(['patient', 'doctor', 'admin', 'clinic']);

interface AdminPushBody {
    targetType: string;
    target: string;
    title: string;
    body: string;
    url?: string;
    imageUrl?: string;
}

interface Recipient {
    uid: string;
    role: string;
    email: string | null;
}

function validWebUrl(value: string): boolean {
    try {
        const parsed = new URL(value, 'https://aurasutra.org');
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

function parseBody(raw: unknown): AdminPushBody | null {
    if (!raw || typeof raw !== 'object') return null;
    const value = raw as Record<string, unknown>;
    const targetType = typeof value.targetType === 'string' ? value.targetType : '';
    const title = typeof value.title === 'string' ? value.title.trim() : '';
    const body = typeof value.body === 'string' ? value.body.trim() : '';
    const target = typeof value.target === 'string' ? value.target.trim() : '';
    const url = typeof value.url === 'string' ? value.url.trim() : '';
    const imageUrl = typeof value.imageUrl === 'string' ? value.imageUrl.trim() : '';

    if (!TARGET_TYPES.has(targetType)) return null;
    if (!title || title.length > 120) return null;
    if (!body || body.length > 500) return null;
    if (targetType !== 'all' && targetType !== 'patients_and_doctors' && !target) return null;
    if (targetType === 'role' && !TARGET_ROLES.has(target.toLowerCase())) return null;
    if (url && !validWebUrl(url)) return null;
    if (imageUrl && !validWebUrl(imageUrl)) return null;

    return { targetType, target, title, body, url, imageUrl };
}

async function resolveRecipients(input: AdminPushBody): Promise<Recipient[]> {
    if (input.targetType === 'email') {
        return await sql`
            SELECT DISTINCT u.uid, u.role, u.email
            FROM public.users u
            JOIN public.push_tokens pt ON pt.uid = u.uid
            WHERE LOWER(u.email) = LOWER(${input.target})
        `;
    }

    if (input.targetType === 'uid') {
        return await sql`
            SELECT DISTINCT u.uid, u.role, u.email
            FROM public.users u
            JOIN public.push_tokens pt ON pt.uid = u.uid
            WHERE u.uid::text = ${input.target}
        `;
    }

    if (input.targetType === 'role') {
        return await sql`
            SELECT DISTINCT u.uid, u.role, u.email
            FROM public.users u
            JOIN public.push_tokens pt ON pt.uid = u.uid
            WHERE u.role = ${String(input.target).toLowerCase()}
        `;
    }

    if (input.targetType === 'patients_and_doctors') {
        return await sql`
            SELECT DISTINCT u.uid, u.role, u.email
            FROM public.users u
            JOIN public.push_tokens pt ON pt.uid = u.uid
            WHERE u.role IN ('patient', 'doctor')
        `;
    }

    return await sql`
        SELECT DISTINCT u.uid, u.role, u.email
        FROM public.users u
        JOIN public.push_tokens pt ON pt.uid = u.uid
    `;
}

export async function POST(request: NextRequest) {
    const admin = await requireAdminSession();
    if (!admin.ok) return admin.response;

    const email = admin.data.email;

    const raw = await request.json().catch(() => null);
    const input = parseBody(raw);
    if (!input) {
        return NextResponse.json({ success: false, error: 'Invalid push payload' }, { status: 400 });
    }

    try {
        const recipients = await resolveRecipients(input);
        if (recipients.length === 0) {
            return NextResponse.json({ success: false, error: 'No registered devices matched' }, { status: 404 });
        }

        const runId = randomUUID();
        const imageUrl = input.imageUrl || DEFAULT_IMAGE;
        const sent: Array<{ uid: string; role: string; notification_id: string | null }> = [];
        const errors: Array<{ uid: string; role: string; error: string }> = [];

        for (const recipient of recipients) {
            const role = String(recipient.role || 'patient').toLowerCase();
            const isDoctor = role === 'doctor';
            const actionUrl = input.url || (isDoctor ? '/notifications' : NOTIFICATION_URLS.notifications);
            const eventKey = `admin_push:${runId}:${recipient.uid}`;

            try {
                const result = await notifyOnce({
                    uid: recipient.uid,
                    eventKey,
                    type: 'general',
                    actionUrl,
                    title: input.title,
                    body: input.body,
                    metadata: {
                        event_key: eventKey,
                        kind: 'admin_push',
                        run_id: runId,
                        target_type: input.targetType,
                        target: input.target || null,
                        admin_uid: admin.data.uid,
                        admin_email: email,
                        image_url: imageUrl,
                        aid: null,
                        appointment_id: null,
                    },
                    push: true,
                    pushChannelId: isDoctor ? DOCTOR_PUSH_CHANNEL : PATIENT_PUSH_CHANNEL,
                });

                sent.push({
                    uid: recipient.uid,
                    role,
                    notification_id: result.notification?.notification_id || null,
                });
            } catch (error) {
                errors.push({
                    uid: recipient.uid,
                    role,
                    error: error instanceof Error ? error.message : 'Push failed',
                });
            }
        }

        return NextResponse.json({
            success: errors.length === 0,
            error: errors[0]?.error || null,
            runId,
            sent: sent.length,
            failed: errors.length,
            recipients: sent,
            errors,
        }, { status: errors.length === 0 ? 200 : 207 });
    } catch (error) {
        console.error('[admin-push] failed:', error);
        return NextResponse.json({ success: false, error: 'Failed to send push notifications' }, { status: 500 });
    }
}
