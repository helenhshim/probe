// The hosted demo's last question ID, kept only in the visitor's browser, so the next interview
// asks a different one. The server only matches it against guide IDs, so a bad value is harmless.
export const LAST_QUESTION_KEY = "probe_last_question";

type Box = Pick<Storage, "getItem" | "setItem">;

export function readLastQuestion(box: Box | null): string | undefined {
  try {
    const v = box?.getItem(LAST_QUESTION_KEY);
    return v && /^[a-z_]{1,64}$/.test(v) ? v : undefined;
  } catch {
    return undefined; // storage blocked: the pick may repeat, which is fine
  }
}

export function saveLastQuestion(box: Box | null, id: string): void {
  try {
    box?.setItem(LAST_QUESTION_KEY, id);
  } catch {
    // storage blocked
  }
}
