'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { inboxApi, type InboxItem } from '../../../lib/api/inbox.api';
import { Button } from '../../../components/ui/button';

export default function NotificationsPage() {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = useCallback(async () => {
    try {
      const res = await inboxApi.list(page);
      setItems(res.data);
      setTotalPages(res.totalPages);
    } catch {
      toast.error('Failed to load notifications');
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
      await load();
    } catch {
      toast.error('Could not update notifications');
    }
  };

  return (
    <div className="p-8 max-w-2xl space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <Button size="sm" variant="outline" onClick={() => act(inboxApi.markAllRead)}>Mark all read</Button>
      </div>
      {items.length === 0 && <p className="text-sm text-muted-foreground">No notifications yet.</p>}
      {items.map((item) => (
        <div key={item.id} className="flex items-center gap-2 border-b border-border py-2 text-sm">
          <div className={`flex-1 ${item.readAt ? 'text-muted-foreground' : 'font-medium'}`}>
            {item.data?.shipmentId ? <Link href={`/shipments/${item.data.shipmentId}`}>{item.message}</Link> : item.message}
            <p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</p>
          </div>
          {!item.readAt && <Button size="sm" variant="ghost" onClick={() => act(() => inboxApi.markRead(item.id))}>Mark read</Button>}
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}
