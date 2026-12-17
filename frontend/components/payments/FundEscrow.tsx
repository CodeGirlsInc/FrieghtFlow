'use client';

import { useCallback, useEffect, useState } from 'react';
import { paymentApi } from '../../lib/api/payments.api';
import { getErrorMessage } from '../../lib/api/client';
import { signWithWallet } from '../../lib/stellar-wallet';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export function FundEscrow({ shipmentId }: { shipmentId: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus((await paymentApi.getByShipmentId(shipmentId))?.status ?? null);
    } catch {
      setStatus(null);
    }
  }, [shipmentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const fund = async () => {
    setBusy(true);
    setError('');
    try {
      const { paymentId, unsignedXdr } = await paymentApi.initiate(shipmentId);
      await paymentApi.submit(shipmentId, paymentId, await signWithWallet(unsignedXdr));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : (getErrorMessage(err) ?? 'Funding failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Escrow</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>Payment status: {status ?? 'not funded'}</p>
        {(status === null || status === 'pending') && (
          <Button size="sm" disabled={busy} onClick={fund}>{busy ? 'Funding…' : 'Fund escrow'}</Button>
        )}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
