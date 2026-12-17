import { DEFAULT_API_BASE, parseApiBase } from './api-url';

export { DEFAULT_API_BASE };

// next.config.ts rejects a bad value at build time. At runtime, never throw at
// import: that would blank every page before an error boundary can render.
function getApiBase(value: string | undefined): string {
  try {
    return parseApiBase(value);
  } catch (error) {
    console.error(error);
    return DEFAULT_API_BASE;
  }
}

export const API_BASE = getApiBase(process.env.NEXT_PUBLIC_API_URL);
export const SOCKET_ORIGIN = new URL(API_BASE).origin;
