import { clearHistory, listHistory } from "../../../server/history";
import { realDeps } from "../../../server/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (r: { status: number; body: unknown }) =>
  r.status === 204 ? new Response(null, { status: 204 }) : Response.json(r.body, { status: r.status });

export async function GET() {
  return reply(await listHistory(realDeps()));
}

export async function DELETE() {
  return reply(await clearHistory(realDeps()));
}
