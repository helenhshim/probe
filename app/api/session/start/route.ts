import { NextResponse } from "next/server";
import { realDeps } from "../../../../server/context";
import { startSession } from "../../../../server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const r = await startSession(realDeps());
  return NextResponse.json(r.body, { status: r.status });
}
