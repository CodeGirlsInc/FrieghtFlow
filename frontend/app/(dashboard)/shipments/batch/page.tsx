'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CSV_TEMPLATE, parseBatchCsv, type BatchRow } from '../../../../lib/batch-csv';
import { shipmentApi } from '../../../../lib/api/shipment.api';
import { getErrorMessage } from '../../../../lib/api/client';
import { Button } from '../../../../components/ui/button';

export default function BatchShipmentsPage() {
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [results, setResults] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (file?: File) => {
    setResults({});
    setError('');
    setRows([]);
    if (!file) return;
    try {
      setRows(parseBatchCsv(await file.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the file.');
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await shipmentApi.createBatch(rows.map((r) => r.payload));
      setResults(Object.fromEntries(res.items.map((i) => [i.index, i.success ? 'Created' : (i.error ?? 'Failed')])));
      toast.success(`${res.succeeded} created, ${res.failed} failed`);
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Batch upload failed');
    } finally {
      setBusy(false);
    }
  };

  const valid = rows.length > 0 && rows.every((r) => r.errors.length === 0);
  const submitted = Object.keys(results).length > 0;

  return (
    <div className="p-8 max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Batch create shipments</h1>
      <a className="text-sm text-primary hover:underline" download="shipments-template.csv"
        href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`}>
        Download CSV template
      </a>
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="block text-sm"
        onChange={(e) => void load(e.target.files?.[0])} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ol className="space-y-1 text-sm">
        {rows.map((row, i) => (
          <li key={i}>
            {i + 1}. {row.payload.origin} → {row.payload.destination}{' '}
            {row.errors.length > 0 && <span className="text-destructive">{row.errors.join('; ')}</span>}
            {results[i] && <span className="text-muted-foreground">{results[i]}</span>}
          </li>
        ))}
      </ol>
      <Button disabled={!valid || busy || submitted} onClick={submit}>Create {rows.length || ''} shipments</Button>
    </div>
  );
}
