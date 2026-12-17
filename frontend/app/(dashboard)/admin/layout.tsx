'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '../../../stores/auth.store';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, fetchCurrentUser } = useAuthStore();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (user) return;
    void Promise.resolve(fetchCurrentUser()).finally(() => setChecked(true));
  }, [user, fetchCurrentUser]);

  const denied = user ? user.role !== 'admin' : checked;

  useEffect(() => {
    if (denied) router.replace('/dashboard');
  }, [denied, router]);

  // Children stay unmounted until the role is confirmed, so no admin API is called.
  if (user?.role !== 'admin') return null;

  return <>{children}</>;
}
