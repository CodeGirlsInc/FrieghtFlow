'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { webhooksApi, type Webhook } from '../../../../lib/api/webhooks.api';
import { getErrorMessage } from '../../../../lib/api/client';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';

function generateSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return 'whsec_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export default function WebhooksPage() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');

  useEffect(() => {
    webhooksApi.list().then(setWebhooks).catch(() => toast.error('Failed to load webhooks'));
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = generateSecret();
    try {
      const created = await webhooksApi.create({ url: url.trim(), secret: next });
      // Keep only what the list renders; never retain a secret echoed by the API.
      setWebhooks((prev) => [...prev, { id: created.id, url: created.url, createdAt: created.createdAt }]);
      setSecret(next);
      setUrl('');
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Failed to add webhook');
    }
  };

  const remove = async (webhook: Webhook) => {
    if (!window.confirm(`Delete the webhook for ${webhook.url}?`)) return;
    try {
      await webhooksApi.remove(webhook.id);
      setWebhooks((prev) => prev.filter((w) => w.id !== webhook.id));
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Failed to delete webhook');
    }
  };

  return (
    <div className="p-8 max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Webhooks</h1>
      <form onSubmit={add} className="flex gap-2">
        <Input aria-label="Endpoint URL" type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/hooks" />
        <Button type="submit">Add</Button>
      </form>
      {secret && (
        <div role="status" className="rounded-md border border-border p-3 text-sm">
          Signing secret (shown once): <code className="break-all">{secret}</code>
          <Button size="sm" variant="ghost" onClick={() => setSecret('')}>Done</Button>
        </div>
      )}
      <ul className="space-y-2">
        {webhooks.map((w) => (
          <li key={w.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1 break-all">{w.url}</span>
            <Button size="sm" variant="destructive" onClick={() => remove(w)}>Delete</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
