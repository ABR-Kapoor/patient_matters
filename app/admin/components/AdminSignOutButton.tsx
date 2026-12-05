'use client';

import { useState } from 'react';
import { useClerk } from '@clerk/nextjs';
import toast from 'react-hot-toast';
import { LogOut, Loader2 } from 'lucide-react';

interface AdminSignOutButtonProps {
    compact?: boolean;
}

export default function AdminSignOutButton({ compact = false }: AdminSignOutButtonProps) {
    const { signOut } = useClerk();
    const [loading, setLoading] = useState(false);

    async function handleSignOut() {
        setLoading(true);
        try {
            await signOut({ redirectUrl: '/' });
            window.location.assign('/');
        } catch (error) {
            console.error('Admin sign-out failed', error);
            toast.error('Logout failed. Please try again.');
            setLoading(false);
        }
    }

    return (
        <button
            type="button"
            onClick={handleSignOut}
            disabled={loading}
            aria-label="Log out"
            className={compact
                ? 'flex items-center gap-2 rounded-xl border border-[#f0c9c3] bg-[#fff4f2] px-3 py-2 text-xs font-semibold text-[#8a2d22] disabled:opacity-60'
                : 'flex w-full items-center gap-2 rounded-xl border border-[#f0c9c3] bg-[#fff4f2] px-4 py-3 text-sm font-semibold text-[#8a2d22] transition hover:bg-[#ffe9e5] disabled:opacity-60'}
        >
            {loading ? <Loader2 size={compact ? 15 : 16} className="animate-spin" /> : <LogOut size={compact ? 15 : 16} />}
            Log out
        </button>
    );
}
