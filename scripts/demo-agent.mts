// Creates or updates the hosted demo's ElevenLabs agent from the guide (TDD section 3).
//   npm run demo-agent             dry run: prints the settings, sends nothing
//   npm run demo-agent -- --apply  sends them (needs ELEVENLABS_API_KEY; ELEVENLABS_DEMO_AGENT_ID updates, else creates)
// On create, the new agent ID is written to .env.local only. Neither the key nor the ID is printed.
import { readFileSync, writeFileSync } from "node:fs";
import { loadGuide } from "../core/guide";
import { dailyCap } from "../server/limiter";
import { DEMO_AGENT_VARIABLE, demoAgentBody, type Tts } from "../server/demoAgent";

/** Every {{variable}} named in the text, sorted, so a read-back can check it is only question_id. */
const variablesIn = (text: string) => [...new Set([...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].sort();

// The voice is whatever the local agent uses (set in the ElevenLabs dashboard, not in the repo),
// so the demo and the local app sound the same. Dry runs skip this and send nothing.
async function localVoice(): Promise<Tts> {
  const key = process.env.ELEVENLABS_API_KEY, local = process.env.ELEVENLABS_LOCAL_AGENT_ID;
  if (!key || !local) throw new Error("ELEVENLABS_API_KEY and ELEVENLABS_LOCAL_AGENT_ID are needed to copy the local agent's voice");
  const res = await fetch(`https://api.elevenlabs.io/v1/convai/agents/${local}`, { headers: { "xi-api-key": key } });
  if (!res.ok) throw new Error(`Couldn't read the local agent (HTTP ${res.status})`);
  const t = ((await res.json()) as any).conversation_config?.tts;
  if (!t?.voice_id) throw new Error("The local agent has no voice_id");
  const { voice_id, model_id, stability, speed, similarity_boost } = t;
  return { voice_id, model_id, stability, speed, similarity_boost };
}

const apply = process.argv.includes("--apply");
const body = demoAgentBody(loadGuide(), dailyCap(process.env), apply ? await localVoice() : undefined);
if (!apply) {
  const { prompt, ...agent } = body.conversation_config.agent.prompt;
  console.log(JSON.stringify({ ...body, conversation_config: { ...body.conversation_config, agent: { ...body.conversation_config.agent, prompt: { ...agent, prompt: `(${prompt.length} chars)` } } } }, null, 2));
  console.log(`\nVariables in the prompt: ${variablesIn(prompt).join(", ") || "none"}. In the first message: ${variablesIn(body.conversation_config.agent.first_message).join(", ") || "none"}.`);
  console.log(`The page passes ${DEMO_AGENT_VARIABLE} (a guide question ID). A missing or unknown ID asks the fallback question.`);
  console.log("\nDry run. Add --apply to create or update the agent.");
  process.exit(0);
}

const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("ELEVENLABS_API_KEY missing from .env.local");
const id = process.env.ELEVENLABS_DEMO_AGENT_ID || undefined;
const base = "https://api.elevenlabs.io/v1/convai/agents";
const res = await fetch(id ? `${base}/${id}` : `${base}/create`, {
  method: id ? "PATCH" : "POST",
  headers: { "xi-api-key": key, "content-type": "application/json" },
  body: JSON.stringify(body),
});
const text = await res.text();
if (!res.ok) {
  console.error(`HTTP ${res.status}`, text.slice(0, 1500));
  process.exit(1);
}
const agentId = id ?? (JSON.parse(text) as { agent_id: string }).agent_id;
if (!id) {
  const env = readFileSync(".env.local", "utf8");
  const line = `ELEVENLABS_DEMO_AGENT_ID=${agentId}`;
  writeFileSync(".env.local", /^ELEVENLABS_DEMO_AGENT_ID=.*$/m.test(env) ? env.replace(/^ELEVENLABS_DEMO_AGENT_ID=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
  console.log("created; agent ID written to .env.local");
} else console.log("updated existing agent");

// Read back what matters. No IDs.
const got = (await (await fetch(`${base}/${agentId}`, { headers: { "xi-api-key": key } })).json()) as any;
const cc = got.conversation_config, ps = got.platform_settings;
console.log(JSON.stringify({
  llm: cc?.agent?.prompt?.llm,
  max_duration_seconds: cc?.conversation?.max_duration_seconds,
  // Expect ["question_id"] in the prompt and none in the first message.
  variables_in_prompt: variablesIn(String(cc?.agent?.prompt?.prompt ?? "")),
  variables_in_first_message: variablesIn(String(cc?.agent?.first_message ?? "")),
  auth: ps?.auth?.enable_auth,
  privacy: { record_voice: ps?.privacy?.record_voice, retention_days: ps?.privacy?.retention_days, delete_audio: ps?.privacy?.delete_audio },
  daily_limit: ps?.call_limits?.daily_limit,
  voice_matches_local: cc?.tts?.voice_id === body.conversation_config.tts?.voice_id,
  overrides: ps?.overrides?.conversation_config_override,
}, null, 2));
