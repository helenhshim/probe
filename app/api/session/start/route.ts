import { NextResponse } from "next/server";
import { realDeps } from "../../../../server/context";
import { startSession } from "../../../../server/session";
import { visitorKey } from "../../../../server/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const deps = realDeps();
  // The body is optional: { questionId } to try one question again, { lastQuestionId } so the demo
  // doesn't ask the same question twice in a row. Both are only matched against guide IDs.
  const body = (await req.json().catch(() => null)) as { questionId?: unknown; lastQuestionId?: unknown } | null;
  const r = await startSession(deps, visitorKey(req.headers, deps.env), { questionId: body?.questionId, lastQuestionId: body?.lastQuestionId });
  return NextResponse.json(r.body, { status: r.status });
}
