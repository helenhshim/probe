import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Probe: voice mock interviewer",
  description: "Practice a behavioral answer out loud and get probed on what's missing.",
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
