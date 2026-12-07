// Typed replies reach the voice agent as plain text. Without closing punctuation the agent can read
// one as an unfinished sentence and call skip_turn, so it never answers (seen in the first typed run).

/** The text to send: trimmed, with a final period when it doesn't already end in punctuation. */
export function forAgent(text: string): string {
  const t = text.trim();
  return t && !/[.!?…)"'”’]$/.test(t) ? `${t}.` : t;
}

/** Comparison key for spotting an echoed typed reply: case, spacing and final punctuation ignored. */
export function echoKey(text: string): string {
  return text.trim().replace(/\s+/g, " ").replace(/[.!?…]+$/, "").toLowerCase();
}
