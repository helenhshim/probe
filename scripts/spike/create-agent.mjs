// T1 spike: create (or update) the local agent from agent-config.mjs.
// Usage: node --env-file=.env.local scripts/spike/create-agent.mjs [--llm claude-haiku-4-5]
// Writes ELEVENLABS_LOCAL_AGENT_ID into .env.local on first create. Never prints keys or the ID.
import { readFileSync, writeFileSync } from "node:fs";
import { agentBody } from "./agent-config.mjs";

const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("ELEVENLABS_API_KEY missing from .env.local");
const llmArg = process.argv.indexOf("--llm");
const body = agentBody(llmArg > 0 ? { llm: process.argv[llmArg + 1] } : {});
const id = process.env.ELEVENLABS_LOCAL_AGENT_ID || undefined;
const base = "https://api.elevenlabs.io/v1/convai/agents";
const res = await fetch(id ? `${base}/${id}` : `${base}/create`, {
  method: id ? "PATCH" : "POST",
  headers: { "xi-api-key": key, "content-type": "application/json" },
  body: JSON.stringify(body),
});
const text = await res.text();
if (!res.ok) { console.error(`HTTP ${res.status}`, text.slice(0, 2000)); process.exit(1); }
if (!id) {
  const { agent_id } = JSON.parse(text);
  const env = readFileSync(".env.local", "utf8");
  const line = `ELEVENLABS_LOCAL_AGENT_ID=${agent_id}`;
  writeFileSync(".env.local", /^ELEVENLABS_LOCAL_AGENT_ID=.*$/m.test(env) ? env.replace(/^ELEVENLABS_LOCAL_AGENT_ID=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
  console.log("created; agent ID written to .env.local");
} else {
  console.log("updated existing agent");
}
// Read back the settings that matter (no IDs printed)
const got = await (await fetch(`${base}/${id ?? JSON.parse(text).agent_id}`, { headers: { "xi-api-key": key } })).json();
const cc = got.conversation_config, ps = got.platform_settings;
console.log(JSON.stringify({
  llm: cc?.agent?.prompt?.llm,
  built_in_tools: Object.keys(cc?.agent?.prompt?.built_in_tools ?? {}).filter((k) => cc.agent.prompt.built_in_tools[k]),
  turn: { eagerness: cc?.turn?.turn_eagerness, timeout: cc?.turn?.turn_timeout, soft_timeout: cc?.turn?.soft_timeout_config },
  max_duration_seconds: cc?.conversation?.max_duration_seconds,
  auth: ps?.auth?.enable_auth,
  privacy: { record_voice: ps?.privacy?.record_voice, retention_days: ps?.privacy?.retention_days, delete_audio: ps?.privacy?.delete_audio, zero_retention_mode: ps?.privacy?.zero_retention_mode },
  overrides: ps?.overrides?.conversation_config_override,
}, null, 2));
