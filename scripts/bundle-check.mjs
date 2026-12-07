// TDD section 10, rule 1: no key in the browser bundle. Run after `npm run build`.
// Looks for key shapes and for the real values in this environment. Never prints a value.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk(".next/static"), ...walk("public")];
const text = files.map((f) => readFileSync(f, "utf8")).join("\n");
let bad = 0;
for (const shape of ["sk-ant", "xi-api-key", "UPSTASH_REDIS_REST", "KV_REST_API"]) {
  if (text.includes(shape)) { console.error(`FOUND ${shape}`); bad++; }
}
for (const name of ["ELEVENLABS_API_KEY", "ANTHROPIC_API_KEY", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN", "ELEVENLABS_LOCAL_AGENT_ID", "ELEVENLABS_DEMO_AGENT_ID", "SENSITIVE_TERMS"]) {
  const v = process.env[name];
  if (v && v.length >= 8 && text.includes(v)) { console.error(`FOUND the value of ${name}`); bad++; }
}
console.log(`${files.length} client files scanned, ${bad} problems`);
process.exit(bad ? 1 : 0);
