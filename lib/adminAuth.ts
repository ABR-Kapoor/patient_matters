import { auth } from '@clerk/nextjs/server';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { isAdminEmail } from '@/lib/admin';

export interface AdminIdentity {
    clerkId: string;
    uid: string;
    email: string;
    name: string | null;
}

export type AdminAuthResult =
    | { ok: true; data: AdminIdentity }
    | { ok: false; response: NextResponse };

function fail(status: number, error: string, message: string): AdminAuthResult {
    return {
        ok: false,
        response: NextResponse.json({ success: false, error, message }, { status }),
    };
}

export async function requireAdminSession(): Promise<AdminAuthResult> {
    const h = await headers();
    if (h.get('authorization')?.startsWith('Bearer ')) {
        return fail(403, 'ADMIN_SESSION_REQUIRED', 'Use the admin web session to send custom notifications.');
    }

    const session = await auth();
    if (!session.userId) {
        return fail(401, 'UNAUTHENTICATED', 'Sign in with an admin account to continue.');
    }

    const [user] = await sql`
        SELECT uid, email, name
        FROM users
        WHERE auth_id = ${session.userId}
        LIMIT 1
    `;

    const email = String(user?.email || '').trim().toLowerCase();
    if (!user || !isAdminEmail(email)) {
        return fail(403, 'ADMIN_ACCESS_REQUIRED', 'Admin access required.');
    }

    return {
        ok: true,
        data: {
            clerkId: session.userId,
            uid: user.uid,
            email,
            name: user.name ?? null,
        },
    };
}
