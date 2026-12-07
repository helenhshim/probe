import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // loadGuide reads guides/behavioral.yaml at run time, so the deploy must carry it.
  outputFileTracingIncludes: { "/api/**": ["./guides/**"] },
};

export default nextConfig;
