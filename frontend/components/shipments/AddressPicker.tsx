'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { addressesApi, formatAddress, type Address } from '../../lib/api/addresses.api';

export function AddressPicker({ label, onPick }: { label: string; onPick: (value: string) => void }) {
  const [addresses, setAddresses] = useState<Address[]>([]);

  useEffect(() => {
    (async () => {
      try {
        setAddresses((await addressesApi.list()) ?? []);
      } catch {
        // The picker is optional; the field stays free text.
      }
    })();
  }, []);

  if (addresses.length === 0) {
    return <Link href="/settings/addresses" className="text-xs text-primary hover:underline">Manage saved addresses</Link>;
  }

  return (
    <select aria-label={label} value="" className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
      onChange={(e) => {
        const found = addresses.find((a) => a.id === e.target.value);
        if (found) onPick(formatAddress(found));
      }}>
      <option value="">Use a saved address…</option>
      {addresses.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
    </select>
  );
}
