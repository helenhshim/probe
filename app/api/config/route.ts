import { NextResponse } from "next/server";
import { appMode, callLimitSec } from "../../../server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the page needs before it starts: the mode (decided here, never by the browser) and the call length. */
export async function GET() {
  return NextResponse.json({ mode: appMode(process.env), limitSec: callLimitSec(process.env), privacyUrl: process.env.DEMO_PRIVACY_URL || null });
}
