'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../stores/auth.store';
import { shipmentApi } from '../../lib/api/shipment.api';
import { carrierCertificationsApi } from '../../lib/api/carrier-certifications.api';

const DISMISS_KEY = 'onboarding_checklist_dismissed';

interface Step { label: string; href: string; done: boolean }

export default function OnboardingChecklist() {
  const { user } = useAuthStore();
  const [dismissed, setDismissed] = useState(true);
  const [steps, setSteps] = useState<Step[] | null>(null);

  useEffect(() => {
    setDismissed(localStorage.getItem(DISMISS_KEY) === 'true');
  }, []);

  useEffect(() => {
    if (!user || (user.role !== 'shipper' && user.role !== 'carrier')) return;
    let active = true;
    (async () => {
      try {
        const shipments = await shipmentApi.list({ limit: 1 });
        const next: Step[] = [
          { label: 'Verify email', href: '/profile', done: user.isEmailVerified },
          { label: 'Link your wallet', href: '/profile', done: Boolean(user.walletAddress) },
        ];
        if (user.role === 'carrier') {
          const certifications = await carrierCertificationsApi.listMine();
          next.push(
            { label: 'Upload certifications', href: '/carrier/certifications', done: certifications.length > 0 },
            { label: 'Accept your first shipment', href: '/marketplace', done: shipments.total > 0 },
          );
        } else {
          next.push({ label: 'Create your first shipment', href: '/shipments/new', done: shipments.total > 0 });
        }
        if (active) setSteps(next);
      } catch {
        // The checklist is optional: stay hidden if its data cannot be loaded.
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  if (dismissed || !steps) return null;
  const completed = steps.filter((s) => s.done).length;
  if (completed === steps.length) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, 'true');
    setDismissed(true);
  };

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm" role="region" aria-label="Onboarding checklist">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Get started: {completed}/{steps.length} complete</h2>
        <button onClick={dismiss} aria-label="Dismiss checklist" className="text-muted-foreground">✕</button>
      </div>
      <ul className="space-y-1">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true">{step.done ? '✓' : '○'}</span>
            <Link href={step.href} className={step.done ? 'text-muted-foreground line-through' : 'hover:underline'}>
              {step.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
