// Copies the audio worklets the voice SDK needs into public/elevenlabs/, so the page serves them itself.
// Without this the SDK builds them from blob: or data: URLs and fetches libsamplerate from a CDN, and a
// strict Content Security Policy blocks both. Copied, never committed: the processor name carries a hash
// of the installed @elevenlabs/client version, so a stale copy would not register.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/elevenlabs";
mkdirSync(out, { recursive: true });
for (const f of ["rawAudioProcessor.js", "audioConcatProcessor.js"]) {
  copyFileSync(`node_modules/@elevenlabs/client/worklets/${f}`, `${out}/${f}`);
}
copyFileSync("node_modules/@alexanderolsen/libsamplerate-js/dist/libsamplerate.worklet.js", `${out}/libsamplerate.worklet.js`);
console.log("copied worklets to", out);
