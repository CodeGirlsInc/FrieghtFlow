'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '../../../../stores/auth.store';
import { auditApi, type AuditEntry } from '../../../../lib/api/audit.api';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';

export default function AuditLogPage() {
  const { user } = useAuthStore();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [adminId, setAdminId] = useState('');
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    auditApi
      .list({ action: action.trim(), adminId, page })
      .then((res) => {
        if (!active) return;
        setEntries(res.data);
        setTotalPages(res.totalPages);
      })
      .catch(() => toast.error('Failed to load the audit log'));
    return () => {
      active = false;
    };
  }, [isAdmin, action, adminId, page]);

  if (!isAdmin) return null;

  return (
    <div className="p-8 space-y-4">
      <h1 className="text-2xl font-bold">Audit log</h1>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Filter by action" placeholder="Action" value={action} className="w-56"
          onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        {adminId && (
          <Button size="sm" variant="outline" onClick={() => { setAdminId(''); setPage(1); }}>
            Clear actor filter
          </Button>
        )}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground"><th>Actor</th><th>Action</th><th>Target</th><th>Time</th></tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} className="border-t border-border">
              <td>
                {e.adminId ? (
                  <button className="hover:underline" onClick={() => { setAdminId(e.adminId as string); setPage(1); }}>
                    {e.admin ? `${e.admin.firstName} ${e.admin.lastName}` : e.adminId}
                  </button>
                ) : '—'}
              </td>
              <td>{e.action}</td>
              <td>{[e.targetType, e.targetId].filter(Boolean).join(' ') || '—'}</td>
              <td>{new Date(e.createdAt).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        Page {page} of {Math.max(totalPages, 1)}
        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}
