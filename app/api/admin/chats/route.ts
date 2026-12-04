import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAdminSession } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get('q') || '').trim();
    const like = `%${query}%`;

    try {
        const chats = await sql`
            WITH archive_stats AS (
                SELECT
                    chat_id,
                    COUNT(*)::int AS batch_count,
                    COALESCE(SUM(message_count), 0)::int AS total_messages,
                    COALESCE(SUM(jsonb_array_length(prescriptions)), 0)::int AS total_prescriptions,
                    MAX(COALESCE(finalized_at, last_message_at, first_archived_at)) AS last_activity_at
                FROM public.chat_history_archives
                GROUP BY chat_id
            ),
            latest AS (
                SELECT DISTINCT ON (chat_id)
                    chat_id,
                    patient_name,
                    doctor_name
                FROM public.chat_history_archives
                ORDER BY chat_id, batch_number DESC, first_archived_at DESC
            )
            SELECT
                c.chat_id,
                c.pid,
                c.did,
                COALESCE(l.patient_name, pu.name) AS patient_name,
                COALESCE(l.doctor_name, du.name) AS doctor_name,
                pu.email AS patient_email,
                du.email AS doctor_email,
                s.batch_count,
                s.total_messages,
                s.total_prescriptions,
                s.last_activity_at
            FROM public.patient_doctor_chats c
            JOIN archive_stats s ON s.chat_id = c.chat_id
            JOIN public.patients p ON p.pid = c.pid
            JOIN public.users pu ON pu.uid = p.uid
            JOIN public.doctors d ON d.did = c.did
            JOIN public.users du ON du.uid = d.uid
            LEFT JOIN latest l ON l.chat_id = c.chat_id
            WHERE ${query} = ''
               OR COALESCE(l.patient_name, pu.name) ILIKE ${like}
               OR COALESCE(l.doctor_name, du.name) ILIKE ${like}
               OR pu.email ILIKE ${like}
               OR du.email ILIKE ${like}
               OR c.chat_id::text = ${query}
            ORDER BY s.last_activity_at DESC NULLS LAST
            LIMIT 250
        `;

        return NextResponse.json({ success: true, chats });
    } catch (err) {
        console.error('Error loading admin chat archive list:', err);
        return NextResponse.json(
            { success: false, error: 'Failed to load archived chats' },
            { status: 500 },
        );
    }
}
