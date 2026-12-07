// Consent for the hosted demo (TDD section 9). Shown when the saved version differs from this one,
// so changing the text below means bumping CONSENT_VERSION. It lives only in the visitor's browser.
export const CONSENT_VERSION = "1";
export const CONSENT_KEY = "vmi_consent";

export const CONSENT_LINES = [
  "ElevenLabs hears your voice and runs the call. The interviewer and the scoring use Anthropic's Claude.",
  "This demo saves nothing. Your call is deleted at ElevenLabs once it is scored, and no transcript is stored on our side.",
  "For adults, 18 or older.",
  "Please don't name other people or share confidential numbers. Make up what you need.",
];

type Box = Pick<Storage, "getItem" | "setItem">;

export function hasConsent(box: Box | null): boolean {
  try {
    return box?.getItem(CONSENT_KEY) === CONSENT_VERSION;
  } catch {
    return false; // storage blocked: ask every time
  }
}

export function saveConsent(box: Box | null): void {
  try {
    box?.setItem(CONSENT_KEY, CONSENT_VERSION);
  } catch {
    // storage blocked: the sheet will come back next time
  }
}
