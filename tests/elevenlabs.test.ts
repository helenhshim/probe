import { describe, expect, it } from "vitest";
import { answerMetrics } from "../core/metrics";
import { mapTranscript, type RawTurn } from "../server/elevenlabs";

const raw: RawTurn[] = [
  { role: "agent", message: "Tell me about a time you led a launch.", time_in_call_secs: 0, source_medium: "audio" },
  { role: "user", message: "We shipped it um on time", time_in_call_secs: 6, source_medium: "audio" },
  { role: "user", message: "Typed: I owned the decision, um", time_in_call_secs: 20, source_medium: "text" },
  { role: "agent", message: "How did you measure it?", time_in_call_secs: 30, source_medium: "text" },
];

describe("mapTranscript typed turns", () => {
  it("marks user text turns as typed and leaves spoken and agent turns alone", () => {
    const turns = mapTranscript(raw);
    expect(turns.map((t) => Boolean(t.typed))).toEqual([false, false, true, false]);
  });

  it("treats a missing source_medium as spoken", () => {
    const turns = mapTranscript([{ role: "user", message: "hello there", time_in_call_secs: 1 }]);
    expect(turns[0].typed).toBeUndefined();
  });

  it("counts typed turns but keeps them out of words, fillers and duration", () => {
    const m = answerMetrics(mapTranscript(raw), 60);
    expect(m).toEqual({ duration_sec: 14, word_count: 6, filler_count: 1, typed_turns: 1 });
  });
});
