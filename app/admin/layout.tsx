import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, BellRing, Megaphone, MessageSquare, ShieldCheck } from 'lucide-react';
import { requireAdminSession } from '@/lib/adminAuth';
import AdminSignOutButton from './components/AdminSignOutButton';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const admin = await requireAdminSession();
    if (!admin.ok) redirect('/unauthorized');

    return (
        <div className="min-h-screen bg-[#f6f7f3] text-[#13322b]">
            <div className="mx-auto flex min-h-screen w-full max-w-[1400px]">
                <aside className="hidden w-72 shrink-0 flex-col border-r border-[#dde7e2] bg-white px-6 py-8 lg:flex">
                    <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#048256] text-white">
                            <ShieldCheck size={22} />
                        </div>
                        <div>
                            <p className="text-sm font-bold">Aurasutra Admin</p>
                            <p className="text-xs text-[#7b8d87]">Operations console</p>
                        </div>
                    </div>

                    <nav className="mt-10 space-y-2">
                        <Link
                            href="/admin/push"
                            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-[#5f736c] transition hover:bg-[#f1f5f3]"
                        >
                            <BellRing size={18} />
                            Send push
                        </Link>
                        <Link
                            href="/admin/broadcast"
                            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-[#5f736c] transition hover:bg-[#f1f5f3]"
                        >
                            <Megaphone size={18} />
                            Broadcast
                        </Link>
                        <Link
                            href="/admin/chats"
                            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-[#5f736c] transition hover:bg-[#f1f5f3]"
                        >
                            <MessageSquare size={18} />
                            Chat archive
                        </Link>
                    </nav>

                    <div className="mt-auto space-y-3">
                        <div className="rounded-2xl border border-[#dde7e2] p-4">
                            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#7b8d87]">Signed in as</p>
                            <p className="mt-2 break-all text-sm text-[#13322b]">{admin.data.email}</p>
                        </div>
                        <Link
                            href="/"
                            className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm text-[#5f736c] transition hover:bg-[#f1f5f3]"
                        >
                            <ArrowLeft size={16} />
                            Back to site
                        </Link>
                        <AdminSignOutButton />
                    </div>
                </aside>

                <main className="min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-12">
                    <div className="mb-6 flex items-center justify-between gap-3 lg:hidden">
                        <Link href="/admin/push" className="flex items-center gap-2 text-sm font-semibold text-[#04704b]">
                            <ShieldCheck size={18} />
                            Aurasutra Admin
                        </Link>
                        <AdminSignOutButton compact />
                    </div>
                    <div className="mb-6 flex gap-2 overflow-x-auto lg:hidden">
                        <Link href="/admin/push" className="shrink-0 rounded-full border border-[#dde7e2] bg-white px-3 py-2 text-xs font-semibold text-[#5f736c]">
                            Send push
                        </Link>
                        <Link href="/admin/broadcast" className="shrink-0 rounded-full border border-[#048256] bg-[#eaf5ef] px-3 py-2 text-xs font-semibold text-[#04704b]">
                            Broadcast
                        </Link>
                        <Link href="/admin/chats" className="shrink-0 rounded-full border border-[#dde7e2] bg-white px-3 py-2 text-xs font-semibold text-[#5f736c]">
                            Chat archive
                        </Link>
                    </div>
                    {children}
                </main>
            </div>
        </div>
    );
}
