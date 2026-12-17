'use client';

import { useCallback, useEffect, useState } from 'react';
import { carriersApi, type CarrierMetrics, type CurrencyEarnings } from '../../lib/api/carriers.api';
import { formatMoney } from '../../lib/format/currency';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export function EarningsPanel() {
  const [data, setData] = useState<{ earnings: CurrencyEarnings[]; metrics: CarrierMetrics } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [earnings, metrics] = await Promise.all([carriersApi.earnings(), carriersApi.metrics()]);
      setData({ earnings: earnings.byCurrency, metrics });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <div className="text-sm text-destructive">
        Could not load earnings.{' '}
        <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-muted-foreground">Loading earnings…</p>;

  const percent = (rate: number) => `${Math.round(rate * 100)}%`;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Earnings and performance</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {data.earnings.length === 0 && <p>No completed jobs yet.</p>}
        {data.earnings.map((e) => (
          <p key={e.currency}>
            <span className="font-semibold">{formatMoney(e.lifetimeEarnings, e.currency)}</span> all time,{' '}
            {formatMoney(e.currentMonthEarnings, e.currency)} this month
          </p>
        ))}
        <p className="text-muted-foreground">
          {data.metrics.totalCompleted} completed · {percent(data.metrics.onTimeRate)} on time ·{' '}
          {percent(data.metrics.cancellationRate)} cancelled
        </p>
      </CardContent>
    </Card>
  );
}
