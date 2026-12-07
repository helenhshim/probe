// T1 spike only. Issues a signed URL for the local agent; the browser never sees the agent ID or key.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const QUESTION = "Tell me about a time you made a call your team disagreed with.";

// Local only. The hosted demo must not expose this route: it would hand out the local agent's signed URL, uncapped.
const notLocal = () => process.env.APP_MODE !== "local";

export async function POST() {
  if (notLocal()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const key = process.env.ELEVENLABS_API_KEY;
  const agent = process.env.ELEVENLABS_LOCAL_AGENT_ID;
  if (!key || !agent) return NextResponse.json({ error: "missing env" }, { status: 500 });
  const r = await fetch(
    `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agent)}`,
    { headers: { "xi-api-key": key }, cache: "no-store" },
  );
  if (!r.ok) return NextResponse.json({ error: `signed url ${r.status}` }, { status: 502 });
  const { signed_url } = (await r.json()) as { signed_url: string };
  return NextResponse.json({ signedUrl: signed_url, question: QUESTION, pastGaps: "Last session, these were missing: metric." });
}
