import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The dev-tools badge sits bottom-left, on top of the sidebar's "Clear all sessions" link, and every other
  // corner holds UI. Errors still show in the overlay without it. Dev only; production never renders it.
  devIndicators: false,
  // loadGuide reads guides/behavioral.yaml at run time, so the deploy must carry it.
  outputFileTracingIncludes: { "/api/**": ["./guides/**"] },
};

export default nextConfig;
