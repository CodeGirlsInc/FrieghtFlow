'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { adminApi } from '../../lib/api/admin.api';
import { getErrorMessage } from '../../lib/api/client';
import { Button } from '../ui/button';

export function EscrowActions({ shipmentId, onDone }: { shipmentId: string; onDone: () => unknown }) {
  const [action, setAction] = useState<'release' | 'refund' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      if (action === 'release') await adminApi.releaseEscrow(shipmentId, reason.trim());
      else await adminApi.refundEscrow(shipmentId, reason.trim());
      toast.success(`Escrow ${action} submitted`);
      setAction(null);
      await onDone();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? `Escrow ${action} failed`);
    } finally {
      setBusy(false);
    }
  };

  if (!action) {
    return (
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => { setReason(''); setAction('release'); }}>Release escrow</Button>
        <Button size="sm" variant="outline" onClick={() => { setReason(''); setAction('refund'); }}>Refund escrow</Button>
      </div>
    );
  }

  return (
    <div role="dialog" aria-label={`Confirm escrow ${action}`} className="space-y-2 rounded-md border border-border p-3">
      <p className="text-sm">Confirm escrow {action}. This cannot be undone.</p>
      <textarea aria-label="Reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)}
        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
        <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={confirm}>Confirm</Button>
      </div>
    </div>
  );
}
