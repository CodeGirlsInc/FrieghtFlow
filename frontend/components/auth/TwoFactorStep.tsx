'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { verifyTwoFactor } from '../../lib/api/auth.api';
import { getErrorMessage } from '../../lib/api/client';
import { useAuthStore } from '../../stores/auth.store';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

export function TwoFactorStep({ challengeToken, onVerified }: { challengeToken: string; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user } = await verifyTwoFactor(challengeToken, code);
      useAuthStore.getState().setUser(user);
      onVerified();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Invalid code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-border bg-card p-6">
      <h1 className="text-xl font-semibold">Enter your sign-in code</h1>
      <p className="text-sm text-muted-foreground">We emailed you a 6-digit code.</p>
      <Input aria-label="Sign-in code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>Verify</Button>
    </form>
  );
}
