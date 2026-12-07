// Content Security Policy with a fresh nonce per request (TDD section 10, rule 10).
// Scripts run only from this site or with the nonce, so a third-party script can't load.
// The browser may talk only to this site and ElevenLabs (the voice socket).
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  // The T1 spike page is a local debugging tool. Its API routes are already closed in the demo; close the page too.
  if (request.nextUrl.pathname.startsWith("/spike") && process.env.APP_MODE !== "local") {
    return new NextResponse("Not found.", { status: 404 });
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    // No 'strict-dynamic': it would ignore 'self' and the nonce would have to reach every chunk.
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    // React sets some style attributes, which a style nonce can't cover.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob: data:",
    // Audio worklets are governed by script-src. The page serves them itself (public/elevenlabs/),
    // so neither blob: nor data: is allowed.
    "connect-src 'self' https://*.elevenlabs.io wss://*.elevenlabs.io",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
