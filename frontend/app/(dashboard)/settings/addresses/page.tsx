'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { addressesApi, formatAddress, type Address, type AddressInput } from '../../../../lib/api/addresses.api';
import { getErrorMessage } from '../../../../lib/api/client';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';

const EMPTY: AddressInput = { label: '', address: '', city: '', country: '' };
const FIELDS = ['label', 'address', 'city', 'country'] as const;

export default function AddressBookPage() {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [draft, setDraft] = useState<AddressInput>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);

  const load = () =>
    addressesApi.list().then(setAddresses).catch(() => toast.error('Failed to load addresses'));

  useEffect(() => {
    void load();
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setDraft(EMPTY);
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Address action failed');
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void run(() => (editing ? addressesApi.update(editing, draft) : addressesApi.create(draft)));
  };

  return (
    <div className="p-8 max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Address book</h1>
      <form onSubmit={save} className="grid gap-2 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <Input key={field} aria-label={field} placeholder={field} required className="capitalize"
            value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })} />
        ))}
        <Button type="submit">{editing ? 'Save changes' : 'Add address'}</Button>
      </form>
      <ul className="space-y-2">
        {addresses.map((a) => (
          <li key={a.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1"><strong>{a.label}</strong>: {formatAddress(a)}</span>
            <Button size="sm" variant="outline" onClick={() => {
              setEditing(a.id);
              setDraft({ label: a.label, address: a.address, city: a.city, country: a.country });
            }}>Edit</Button>
            <Button size="sm" variant="destructive"
              onClick={() => window.confirm(`Delete ${a.label}?`) && run(() => addressesApi.remove(a.id))}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
