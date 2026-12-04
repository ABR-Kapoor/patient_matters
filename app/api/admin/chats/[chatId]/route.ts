import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAdminSession } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ chatId: string }> },
) {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const { chatId } = await params;
    if (!UUID_RE.test(chatId)) {
        return NextResponse.json(
            { success: false, error: 'Invalid chat id' },
            { status: 400 },
        );
    }

    try {
        const [chat] = await sql`
            SELECT
                c.chat_id,
                c.pid,
                c.did,
                c.created_at,
                COALESCE(latest.patient_name, pu.name) AS patient_name,
                COALESCE(latest.doctor_name, du.name) AS doctor_name,
                pu.email AS patient_email,
                du.email AS doctor_email
            FROM public.patient_doctor_chats c
            JOIN public.patients p ON p.pid = c.pid
            JOIN public.users pu ON pu.uid = p.uid
            JOIN public.doctors d ON d.did = c.did
            JOIN public.users du ON du.uid = d.uid
            LEFT JOIN LATERAL (
                SELECT patient_name, doctor_name
                FROM public.chat_history_archives
                WHERE chat_id = c.chat_id
                ORDER BY batch_number DESC, first_archived_at DESC
                LIMIT 1
            ) latest ON true
            WHERE c.chat_id = ${chatId}
            LIMIT 1
        `;

        if (!chat) {
            return NextResponse.json(
                { success: false, error: 'Archived chat not found' },
                { status: 404 },
            );
        }

        const batches = await sql`
            SELECT
                batch_id,
                chat_id,
                batch_number,
                aid,
                pid,
                did,
                patient_name,
                doctor_name,
                transcript,
                prescriptions,
                message_count,
                first_message_at,
                last_message_at,
                first_archived_at,
                finalized_at,
                purged_at,
                created_at,
                updated_at
            FROM public.chat_history_archives
            WHERE chat_id = ${chatId}
            ORDER BY batch_number DESC
        `;

        return NextResponse.json({ success: true, chat, batches });
    } catch (err) {
        console.error('Error loading admin chat archive detail:', err);
        return NextResponse.json(
            { success: false, error: 'Failed to load archived conversation' },
            { status: 500 },
        );
    }
}
