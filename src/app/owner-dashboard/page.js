'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import OwnerDashboard from '@/components/OwnerDashboard';

export default function OwnerDashboardPage() {
  const { currentUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !currentUser) {
      router.replace('/login');
    }
  }, [currentUser, loading, router]);

  if (loading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-zinc-700 border-t-red-600 rounded-full animate-spin" />
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          Initializing Owner Console
        </p>
      </div>
    );
  }

  return <OwnerDashboard email={currentUser.email} />;
}
