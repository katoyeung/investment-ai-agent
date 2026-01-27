'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/lib/store/auth';
import { authApi } from '@/lib/api/auth';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const setAuth = useAuthStore((state) => state.setAuth);
  const _hasHydrated = useAuthStore((state) => state._hasHydrated);
  const setHasHydrated = useAuthStore((state) => state.setHasHydrated);

  // Set hydration flag when zustand persist has restored state
  useEffect(() => {
    if (_hasHydrated) return;

    const timer = setTimeout(() => {
      setHasHydrated(true);
    }, 100);

    return () => clearTimeout(timer);
  }, [_hasHydrated, setHasHydrated]);

  // NOTE: For now, we trust the localStorage user state without server verification
  // The server-side cookies are handled by axios withCredentials
  // Protected routes will handle redirects if API calls return 401

  return <>{children}</>;
}
