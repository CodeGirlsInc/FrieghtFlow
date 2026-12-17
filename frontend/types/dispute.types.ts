export interface Dispute {
  id: string;
  shipmentId: string;
  reason: string;
  status: 'open' | 'resolved' | 'closed';
  evidenceUrls?: string[];
  raisedBy?: string;
  resolution?: string | null;
  resolutionNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}
