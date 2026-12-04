import { requireSessionUser } from '@/lib/authz';
import AdminPushForm from './AdminPushForm';

export const dynamic = 'force-dynamic';

export default async function AdminPushPage() {
    const auth = await requireSessionUser();

    return (
        <div className="mx-auto w-full max-w-6xl">
            <div className="mb-8">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#04704b]">Admin console</p>
                <h1 className="headline-lg mt-2">Send custom push notification</h1>
                <p className="body-md mt-2 max-w-2xl text-[#5f736c]">
                    Send to an email, UID, a patient/doctor role, or every registered device.
                </p>
            </div>
            <AdminPushForm adminEmail={auth.ok ? auth.data.email || '' : ''} />
        </div>
    );
}
