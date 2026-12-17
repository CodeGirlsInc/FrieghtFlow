'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { linkWallet } from '../../lib/wallet-link';
import { updateProfile } from '../../lib/api/auth.api';
import { getErrorMessage } from '../../lib/api/client';
import type { User } from '../../types/auth.types';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';

export function WalletCard({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<User>, success: string) => {
    setBusy(true);
    try {
      onChange(await action());
      toast.success(success);
    } catch (err) {
      toast.error(getErrorMessage(err) ?? (err instanceof Error ? err.message : 'Wallet action failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Stellar wallet</CardTitle>
        <CardDescription>Sign a message to prove the address is yours.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-mono break-all">{user.walletAddress ?? 'No wallet linked.'}</p>
        <div className="flex gap-2">
          <Button type="button" disabled={busy} onClick={() => run(linkWallet, 'Wallet linked')}>
            Connect wallet
          </Button>
          {user.walletAddress && (
            <Button type="button" variant="outline" disabled={busy}
              onClick={() => run(() => updateProfile({ walletAddress: null }), 'Wallet unlinked')}>
              Unlink
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
