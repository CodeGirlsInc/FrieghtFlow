import type { NextConfig } from "next";
import { parseApiBase } from "./lib/api-url";

// Fails `next dev` / `next build` with a clear message instead of failing in the browser.
parseApiBase(process.env.NEXT_PUBLIC_API_URL);

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
