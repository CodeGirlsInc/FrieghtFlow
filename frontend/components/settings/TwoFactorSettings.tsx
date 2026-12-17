'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { twoFactorApi } from '../../lib/api/two-factor.api';
import { getErrorMessage } from '../../lib/api/client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

export function TwoFactorSettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setEnabled((await twoFactorApi.status()).enabled);
      } catch {
        setEnabled(null);
      }
    })();
  }, []);

  if (enabled === null) return null;

  const toggle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await twoFactorApi.setEnabled(!enabled, password);
      setEnabled(res.enabled);
      setPassword('');
      toast.success(`Two-factor authentication ${res.enabled ? 'enabled' : 'disabled'}`);
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Could not update two-factor authentication');
    }
  };

  return (
    <form onSubmit={toggle} className="space-y-2 rounded-lg border border-border p-4">
      <h2 className="font-semibold">Two-factor authentication</h2>
      <p className="text-sm text-muted-foreground">Email a sign-in code at each login. Currently {enabled ? 'on' : 'off'}.</p>
      <Input aria-label="Confirm your password" type="password" autoComplete="current-password"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button type="submit" variant="outline" disabled={!password}>{enabled ? 'Disable' : 'Enable'}</Button>
    </form>
  );
}
