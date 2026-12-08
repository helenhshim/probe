import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import "./globals.css";

const TITLE = "Probe: voice mock interviewer";
const DESCRIPTION = "Practice a behavioral answer out loud and get probed on what's missing.";

/**
 * Absolute base for the share image URL. SITE_URL wins; on Vercel the production domain is next
 * (not the per-deployment URL, which can sit behind deployment protection); locally, the dev server.
 */
function siteUrl(): URL {
  if (process.env.SITE_URL) return new URL(process.env.SITE_URL);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return new URL("http://127.0.0.1:3000");
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  // The image comes from app/opengraph-image.tsx and app/twitter-image.tsx.
  openGraph: { type: "website", url: "/", siteName: "Probe", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Dynamic on purpose: the CSP nonce (proxy.ts) is made per request, so pages can't be prerendered.
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
