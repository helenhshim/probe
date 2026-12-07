// Daily usage and estimated spend for the hosted demo, read from the Redis counters the app writes.
//   npm run usage            last 7 days
//   npm run usage -- 30      last 30 days
// Counts and totals only. No conversation text, no addresses. Needs the Upstash REST vars (pull them with `vercel env pull`).
// Rates are estimates: set them to match your plan.
//   ELEVENLABS_USD_PER_MIN   your ElevenLabs conversational AI rate. No default, because it depends on your plan.
//   ANTHROPIC_USD_PER_MTOK_IN / _OUT   default 2 and 10 (claude-sonnet-5-5 list price)
import { readUsage } from "../server/limiter";
import { DEMO_LIMIT_SEC } from "../server/session";

const env = process.env;
const days = Math.max(1, Math.min(35, Number(process.argv[2]) || 7));
const rows = await readUsage({ fetch, env, now: () => new Date() }, days);
if (!rows) {
  console.error("Couldn't read usage. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (vercel env pull .env.local --environment production).");
  process.exit(1);
}
const num = (v: string | undefined, d?: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const elPerMin = num(env.ELEVENLABS_USD_PER_MIN);
const inRate = num(env.ANTHROPIC_USD_PER_MTOK_IN, 2)!;
const outRate = num(env.ANTHROPIC_USD_PER_MTOK_OUT, 10)!;
const usd = (n: number) => `$${n.toFixed(2)}`;

const tot = { starts: 0, calls: 0, mins: 0, ant: 0, worst: 0 };
console.log(["date", "starts", "calls", "call min", "refused", "scored", "tokens in/out", "claude $", "voice $", "worst-case voice $"].join("\t"));
for (const { date, totals: t } of rows) {
  const g = (k: string) => t[k] ?? 0;
  const mins = g("call_secs") / 60;
  const ant = (g("input_tokens") * inRate + g("output_tokens") * outRate) / 1e6;
  const worstMin = (g("starts") * DEMO_LIMIT_SEC) / 60;
  tot.starts += g("starts");
  tot.calls += g("calls");
  tot.mins += mins;
  tot.ant += ant;
  tot.worst += worstMin;
  console.log(
    [
      date,
      g("starts"),
      g("calls"),
      mins.toFixed(1),
      g("cap_refused") + g("visitor_refused"),
      `${g("scored")}/${g("scored") + g("score_failed")}`,
      `${g("input_tokens")}/${g("output_tokens")}`,
      usd(ant),
      elPerMin === undefined ? "set rate" : usd(mins * elPerMin),
      elPerMin === undefined ? "set rate" : usd(worstMin * elPerMin),
    ].join("\t"),
  );
}
console.log(
  `\nTotal ${days}d: ${tot.starts} starts, ${tot.calls} finished calls, ${tot.mins.toFixed(1)} call min, Claude ${usd(tot.ant)}` +
    (elPerMin === undefined
      ? ". Set ELEVENLABS_USD_PER_MIN to see voice cost."
      : `, voice ${usd(tot.mins * elPerMin)}, total ${usd(tot.ant + tot.mins * elPerMin)} (worst case if every start ran the full ${DEMO_LIMIT_SEC / 60} min: ${usd(tot.worst * elPerMin + tot.ant)}).`),
);
console.log("Note: a start with no matching finish (closed tab, dropped call) is not counted in 'call min', so it can undercount. The vendor dashboards hold the real bill.");
