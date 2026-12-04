import { redirect } from 'next/navigation';
import { requireAdminSession } from '@/lib/adminAuth';
import BroadcastForm from './BroadcastForm';

export const dynamic = 'force-dynamic';

export default async function AdminBroadcastPage() {
    const admin = await requireAdminSession();
    if (!admin.ok) redirect('/unauthorized');

    return <BroadcastForm adminEmail={admin.data.email} />;
}
