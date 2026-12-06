import { deleteSession } from "../../../../server/history";
import { realDeps } from "../../../../server/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await deleteSession(realDeps(), id);
  return r.status === 204 ? new Response(null, { status: 204 }) : Response.json(r.body, { status: r.status });
}
