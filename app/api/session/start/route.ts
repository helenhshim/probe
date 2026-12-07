import { NextResponse } from "next/server";
import { realDeps } from "../../../../server/context";
import { startSession } from "../../../../server/session";
import { visitorKey } from "../../../../server/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const deps = realDeps();
  const r = await startSession(deps, visitorKey(req.headers, deps.env));
  return NextResponse.json(r.body, { status: r.status });
}
