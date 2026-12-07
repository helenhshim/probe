// T1 spike only. Fetches the finished conversation, summarizes it (no text returned), then deletes it.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Item = {
  role: "user" | "agent";
  message: string | null;
  time_in_call_secs: number;
  interrupted?: boolean;
  ignored_as_backchannel?: boolean;
  platform_event?: string | null;
  source_medium?: string | null;
  tool_calls?: { tool_name: string }[];
};

// Local only. The hosted demo must not expose this route: it would hand out the local agent's signed URL, uncapped.
const notLocal = () => process.env.APP_MODE !== "local";

export async function POST(req: Request) {
  if (notLocal()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return NextResponse.json({ error: "missing env" }, { status: 500 });
  const { conversationId } = (await req.json()) as { conversationId?: string };
  if (!conversationId || !/^[\w-]+$/.test(conversationId)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const url = `https://api.elevenlabs.io/v1/convai/conversations/${conversationId}`;
  const H = { "xi-api-key": key };

  let body: { status?: string; transcript?: Item[]; agent_id?: string; metadata?: Record<string, unknown> } = {};
  let http = 0;
  for (let i = 0; i < 20; i++) {
    const r = await fetch(url, { headers: H, cache: "no-store" });
    http = r.status;
    if (r.ok) {
      body = await r.json();
      if (body.status === "done" || body.status === "failed") break;
    }
    await new Promise((res) => setTimeout(res, 3000));
  }
  const t = body.transcript ?? [];
  const summary = {
    http,
    status: body.status,
    agentMatches: body.agent_id === process.env.ELEVENLABS_LOCAL_AGENT_ID,
    durationSecs: body.metadata?.call_duration_secs,
    terminationReason: body.metadata?.termination_reason,
    userTurns: t.filter((x) => x.role === "user").length,
    agentTurns: t.filter((x) => x.role === "agent").length,
    longestUserTurnWords: Math.max(0, ...t.filter((x) => x.role === "user").map((x) => (x.message ?? "").split(/\s+/).filter(Boolean).length)),
    interruptedAgentTurns: t.filter((x) => x.role === "agent" && x.interrupted).length,
    backchannelIgnored: t.filter((x) => x.ignored_as_backchannel).length,
    platformEvents: t.map((x) => x.platform_event).filter(Boolean),
    toolCalls: t.flatMap((x) => (x.tool_calls ?? []).map((c) => c.tool_name)),
    sourceMedium: [...new Set(t.map((x) => x.source_medium).filter(Boolean))],
    agentTurnTimes: t.filter((x) => x.role === "agent").map((x) => x.time_in_call_secs),
  };
  const del = await fetch(url, { method: "DELETE", headers: H });
  const after = await fetch(url, { headers: H, cache: "no-store" });
  return NextResponse.json({ summary, deleteStatus: del.status, getAfterDelete: after.status });
}
