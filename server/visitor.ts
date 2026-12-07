// Who is asking, for the per-visitor daily cap. The address is hashed with a server-side salt before
// it goes anywhere, so Redis only ever sees an opaque key that expires in two days.
import { createHmac } from "node:crypto";

export function visitorKey(headers: Headers, env: Record<string, string | undefined>): string {
  // On Vercel the platform sets x-forwarded-for, replacing whatever the client sent.
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
  return createHmac("sha256", env.DEMO_IP_SALT || "probe-demo").update(ip).digest("hex").slice(0, 24);
}
