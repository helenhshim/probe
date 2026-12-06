import { NextResponse } from "next/server";
import { realDeps } from "../../../../server/context";
import { finishSession } from "../../../../server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Polling ElevenLabs (up to 30 s) plus the scoring call can take a while.
export const maxDuration = 120;

export async function POST(req: Request) {
  let input: unknown = null;
  try {
    input = await req.json();
  } catch {
    // falls through to the 400 from finishSession
  }
  const r = await finishSession(realDeps(), input);
  return NextResponse.json(r.body, { status: r.status });
}
