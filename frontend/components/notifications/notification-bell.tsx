'use client';

import { useState, useRef, useEffect } from 'react';
import { inboxApi } from '../../lib/api/inbox.api';
import Link from 'next/link';
import { useNotificationStore, ShipmentNotification } from '../../stores/notification.store';
import { useSocketStatusStore } from '../../stores/socket-status.store';

const EVENT_LABELS: Record<string, string> = {
  'shipment:created': 'Created',
  'shipment:accepted': 'Accepted',
  'shipment:in_transit': 'In Transit',
  'shipment:delivered': 'Delivered',
  'shipment:completed': 'Completed',
  'shipment:cancelled': 'Cancelled',
  'shipment:disputed': 'Disputed',
  'shipment:dispute_resolved': 'Dispute Resolved',
};

const EVENT_COLORS: Record<string, string> = {
  'shipment:disputed': 'text-destructive',
  'shipment:cancelled': 'text-destructive',
  'shipment:completed': 'text-green-600',
  'shipment:dispute_resolved': 'text-green-600',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function NotificationItem({ n }: { n: ShipmentNotification }) {
  const label = EVENT_LABELS[n.event] ?? 'Updated';
  const color = EVENT_COLORS[n.event] ?? 'text-foreground';
  return (
    <Link
      href={`/shipments/${n.shipmentId}`}
      className={`block px-4 py-3 hover:bg-accent transition-colors ${!n.read ? 'bg-primary/5' : ''}`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0 w-full">
        <div className="min-w-0">
          <p className={`text-xs font-semibold break-words ${color}`}>{label}</p>
          <p className="text-xs text-muted-foreground truncate">
            {n.trackingNumber} · {n.origin} → {n.destination}
          </p>
        </div>
        <span className="text-xs text-muted-foreground whitespace-nowrap flex-shrink-0">
          {timeAgo(n.updatedAt)}
        </span>
      </div>
    </Link>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { notifications, unreadCount, markAllRead, clearAll } = useNotificationStore();
  const socketStatus = useSocketStatusStore((s) => s.status);
  const ref = useRef<HTMLDivElement>(null);

  // Unread count held by the server, so events missed while offline still show.
  const [serverUnread, setServerUnread] = useState(0);
  useEffect(() => {
    (async () => {
      try {
        setServerUnread((await inboxApi.list()).unread ?? 0);
      } catch {
        setServerUnread(0);
      }
    })();
  }, []);

  // Close when clicking outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleOpen = () => {
    setOpen((prev) => !prev);
    if (!open && unreadCount > 0) markAllRead();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={handleOpen}
        aria-label="Notifications"
        className="relative flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
      >
        {/* Bell icon (inline SVG to avoid extra deps) */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount === 0 && serverUnread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-destructive" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
        {socketStatus === 'reconnecting' && (
          <span
            className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-yellow-500 ring-1 ring-background"
            role="status"
            aria-label="Real-time updates reconnecting"
            title="Real-time updates reconnecting…"
          />
        )}
      </button>

      {open && (
        // `w-80` keeps the 320px look on wide screens; the clamp caps it to
        // what actually fits. In (dashboard)/layout.tsx's mobile top bar the
        // bell sits ~2.5rem in from the viewport's right edge (px-4 padding +
        // gap-2 + the hamburger button's p-1.5), so 100vw - 4rem leaves that
        // offset plus a 1.5rem gutter on the left and can never overflow at
        // 320px.
        <div className="absolute right-0 top-10 z-50 w-80 max-w-[calc(100vw-4rem)] rounded-lg border border-border bg-card shadow-lg overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0 px-4 py-3 border-b border-border">
            <p className="text-sm font-semibold min-w-0 truncate">Notifications</p>
            {notifications.length > 0 && (
              <button
                onClick={clearAll}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              >
                Clear all
              </button>
            )}
          </div>

          <Link href="/notifications" className="block px-4 py-2 text-xs text-primary border-b border-border">
            View all{serverUnread > 0 ? ` (${serverUnread} unread)` : ''}
          </Link>

          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {notifications.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                No notifications yet.
              </p>
            ) : (
              notifications.map((n) => <NotificationItem key={n.id} n={n} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}
