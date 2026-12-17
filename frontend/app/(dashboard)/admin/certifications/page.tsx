'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '../../../../stores/auth.store';
import { adminApi, type PendingCertification } from '../../../../lib/api/admin.api';
import { getErrorMessage } from '../../../../lib/api/client';
import { DocumentViewer } from '../../../../components/documents/DocumentViewer';
import { Button } from '../../../../components/ui/button';

export default function CertificationQueuePage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'admin';
  const [items, setItems] = useState<PendingCertification[]>([]);
  const [preview, setPreview] = useState<PendingCertification | null>(null);

  const load = useCallback(() => {
    adminApi.listPendingCertifications().then(setItems).catch(() => toast.error('Failed to load certifications'));
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!isAdmin) return null;

  const decide = async (item: PendingCertification, approve: boolean) => {
    const notes = approve ? undefined : window.prompt('Reason for rejecting?')?.trim();
    if (!approve && !notes) return;
    try {
      await adminApi.verifyCertification(item.id, approve, notes);
      toast.success(approve ? 'Certification verified' : 'Certification rejected');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Action failed');
    }
  };

  return (
    <div className="p-8 space-y-4">
      <h1 className="text-2xl font-bold">Pending certifications</h1>
      {items.length === 0 && <p className="text-sm text-muted-foreground">Nothing to review.</p>}
      {items.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3 text-sm">
          <div className="flex-1">
            <p className="font-medium">{item.documentType}</p>
            <p className="text-muted-foreground">
              Issued by {item.issuedBy}
              {item.expiresAt ? `, expires ${new Date(item.expiresAt).toLocaleDateString()}` : ''}
              {item.notes ? ` · ${item.notes}` : ''}
            </p>
          </div>
          {item.documentId && <Button size="sm" variant="outline" onClick={() => setPreview(item)}>Preview</Button>}
          <Button size="sm" onClick={() => decide(item, true)}>Verify</Button>
          <Button size="sm" variant="destructive" onClick={() => decide(item, false)}>Reject</Button>
        </div>
      ))}
      {preview?.documentId && (
        <DocumentViewer open onClose={() => setPreview(null)} documentId={preview.documentId}
          fileName={preview.documentType} mimeType="application/pdf" />
      )}
    </div>
  );
}
