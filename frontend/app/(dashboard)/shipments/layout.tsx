import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Shipments | FreightFlow',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
