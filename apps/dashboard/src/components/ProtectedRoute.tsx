'use client';

import { useAuthStore } from '@/lib/store/auth';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const _hasHydrated = useAuthStore((s) => s._hasHydrated);

  useEffect(() => {
    // Only redirect after zustand has rehydrated from localStorage
    if (_hasHydrated && !user) {
      router.replace('/login');
    }
  }, [user, _hasHydrated, router]);

  // Show loading while rehydrating
  if (!_hasHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-lg text-slate-700 dark:text-slate-300">Loading...</div>
      </div>
    );
  }

  // After hydration, if no user, return null (will redirect)
  if (!user) {
    return null;
  }

  return <>{children}</>;
}
