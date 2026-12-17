'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../stores/auth.store';
import { shipmentApi } from '../../../lib/api/shipment.api';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Button } from '../../../components/ui/button';
import { ShipmentCard } from '../../../components/shipments/shipment-card';
import { ShipmentCardSkeleton, StatsCardSkeleton } from '../../../components/ui/skeleton';
import { EmptyShipments } from '../../../components/ui/empty-state';
import { Shipment, ShipmentStatus } from '../../../types/shipment.types';
import OnboardingChecklist from '../../../components/dashboard/OnboardingChecklist';
import { useVerificationResend } from '../../../hooks/useVerificationResend';

interface Stats {
  pending: number;
  accepted: number;
  inTransit: number;
  delivered: number;
  completed: number;
}

export default function DashboardPage() {
  const { user, fetchCurrentUser, isLoading } = useAuthStore();
  const [recentShipments, setRecentShipments] = useState<Shipment[]>([]);
  const [stats, setStats] = useState<Stats>({
    pending: 0,
    accepted: 0,
    inTransit: 0,
    delivered: 0,
    completed: 0,
  });
  const [dataLoading, setDataLoading] = useState(true);
  const {
    resend: resendVerification,
    disabled: resendDisabled,
    label: resendLabel,
  } = useVerificationResend();

  useEffect(() => {
    if (!user) fetchCurrentUser();
  }, [user, fetchCurrentUser]);

  useEffect(() => {
    if (!user) return;

    setDataLoading(true);
    Promise.all([
      shipmentApi.list({ limit: 4 }),
      shipmentApi.list({ status: ShipmentStatus.PENDING, limit: 1 }),
      shipmentApi.list({ status: ShipmentStatus.ACCEPTED, limit: 1 }),
      shipmentApi.list({ status: ShipmentStatus.IN_TRANSIT, limit: 1 }),
      shipmentApi.list({ status: ShipmentStatus.DELIVERED, limit: 1 }),
      shipmentApi.list({ status: ShipmentStatus.COMPLETED, limit: 1 }),
    ])
      .then(([recent, pending, accepted, inTransit, delivered, completed]) => {
        setRecentShipments(recent.data);
        setStats({
          pending: pending.total,
          accepted: accepted.total,
          inTransit: inTransit.total,
          delivered: delivered.total,
          completed: completed.total,
        });
      })
      .catch(() => {})
      .finally(() => setDataLoading(false));
  }, [user]);

  if (isLoading || !user) {
    return (
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-7 w-48 bg-muted animate-pulse rounded-md" />
            <div className="h-4 w-24 bg-muted animate-pulse rounded-md" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <StatsCardSkeleton key={i} />)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => <ShipmentCardSkeleton key={i} />)}
        </div>
      </div>
    );
  }

  const isShipper = user.role === 'shipper' || user.role === 'admin';
  const isCarrier = user.role === 'carrier';
  const activeCount = stats.accepted + stats.inTransit + stats.delivered;

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Welcome, {user.firstName}!
          </h1>
          <p className="text-muted-foreground capitalize">{user.role} account</p>
        </div>
        {isShipper && (
          <Button asChild>
            <Link href="/shipments/new">+ New Shipment</Link>
          </Button>
        )}
        {isCarrier && (
          <Button asChild variant="outline">
            <Link href="/marketplace">Browse Marketplace</Link>
          </Button>
        )}
      </div>

      {/* Email verification banner */}
      {!user.isEmailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-700 dark:text-yellow-400">
          <p>
            <strong>Verify your email:</strong> We sent a verification link to{' '}
            <span className="font-medium">{user.email}</span>. Please check your inbox
            to unlock all features.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={resendDisabled}
            onClick={resendVerification}
          >
            {resendLabel}
          </Button>
        </div>
      )}

      <OnboardingChecklist />

      {/* Metric cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {isCarrier ? 'Active Jobs' : 'Active Shipments'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">
              {dataLoading ? '—' : activeCount}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {isCarrier
                ? 'Assigned, in transit or awaiting confirmation'
                : 'Accepted, in transit or awaiting confirmation'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {isCarrier ? 'Awaiting Confirmation' : 'Pending'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">
              {dataLoading ? '—' : isCarrier ? stats.delivered : stats.pending}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {isCarrier ? 'Delivered — confirm completion' : 'Awaiting carrier'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Completed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">
              {dataLoading ? '—' : stats.completed}
            </p>
            <p className="text-xs text-muted-foreground mt-1">All time</p>
          </CardContent>
        </Card>
      </div>

      {/* Recent shipments */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-foreground">Recent Shipments</h2>
          <Link
            href="/shipments"
            className="text-sm text-primary hover:underline"
          >
            View all →
          </Link>
        </div>

        {dataLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <ShipmentCardSkeleton key={i} />
            ))}
          </div>
        ) : recentShipments.length === 0 ? (
          <EmptyShipments
            title={isShipper ? 'No shipments yet' : 'No assigned shipments yet'}
            description={isShipper ? 'Create your first shipment to get started.' : 'Browse the marketplace to find your next job.'}
            onCreate={isShipper ? () => window.location.assign('/shipments/new') : () => window.location.assign('/marketplace')}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recentShipments.map((s) => (
              <ShipmentCard key={s.id} shipment={s} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
