'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { bidsApi, type Bid } from '../../lib/api/bids.api';
import { getErrorMessage } from '../../lib/api/client';
import { formatMoney } from '../../lib/format/currency';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export function BidList({ shipmentId, currency, onAccepted }: {
  shipmentId: string;
  currency: string;
  onAccepted: () => unknown;
}) {
  const [bids, setBids] = useState<Bid[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBids((await bidsApi.list(shipmentId)) ?? []);
    } catch {
      setBids([]);
    }
  }, [shipmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const accept = async (bidId: string) => {
    setBusy(true);
    try {
      await bidsApi.accept(shipmentId, bidId);
      toast.success('Bid accepted.');
      await onAccepted();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Could not accept the bid.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Bids</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {bids.length === 0 && <p className="text-muted-foreground">No bids yet.</p>}
        {bids.map((bid) => (
          <div key={bid.id} className="flex items-center gap-2">
            <span className="flex-1">
              {bid.carrier ? `${bid.carrier.firstName} ${bid.carrier.lastName}: ` : ''}
              {formatMoney(Number(bid.proposedPrice), currency)} ({bid.status})
            </span>
            {bid.status === 'pending' && (
              <Button size="sm" disabled={busy} onClick={() => accept(bid.id)}>Accept</Button>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
