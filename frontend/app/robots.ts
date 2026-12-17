import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard', '/shipments', '/marketplace', '/carrier', '/carriers', '/admin',
        '/profile', '/settings', '/analytics', '/onboarding', '/notifications', '/track/',
      ],
    },
    sitemap: `${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/sitemap.xml`,
  };
}
