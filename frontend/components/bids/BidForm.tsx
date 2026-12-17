'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { bidsApi } from '../../lib/api/bids.api';
import { getErrorMessage } from '../../lib/api/client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

/** Place or withdraw a bid. The API has no "my bids" route, so the id is remembered locally. */
export function BidForm({ shipmentId, label }: { shipmentId: string; label: string }) {
  const key = `ff-bid:${shipmentId}`;
  const [bidId, setBidId] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : localStorage.getItem(key),
  );
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Bid action failed.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(price);
    if (!(value > 0) || value > 1_000_000 || !/^\d+(\.\d{1,2})?$/.test(price)) {
      setError('Enter a price up to 1,000,000 with at most 2 decimals.');
      return;
    }
    setError('');
    void run(async () => {
      const bid = await bidsApi.submit(shipmentId, { proposedPrice: value });
      localStorage.setItem(key, bid.id);
      setBidId(bid.id);
      toast.success('Bid placed.');
    });
  };

  const withdraw = () =>
    void run(async () => {
      await bidsApi.withdraw(shipmentId, bidId as string);
      localStorage.removeItem(key);
      setBidId(null);
      toast.success('Bid withdrawn.');
    });

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="flex-1">{label}</span>
      {bidId ? (
        <Button size="sm" variant="outline" disabled={busy} onClick={withdraw}>Withdraw bid</Button>
      ) : (
        <form onSubmit={submit} noValidate className="flex gap-2">
          <Input
            aria-label={`Bid price for ${label}`}
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-28"
          />
          <Button size="sm" type="submit" disabled={busy}>Place bid</Button>
        </form>
      )}
      {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
    </div>
  );
}
