// Prints the agent prompt and first message rendered from guides/behavioral.yaml (TDD section 4).
// Paste these into the ElevenLabs agent, or compare with scripts/spike/agent-config.mjs.
// Usage: npm run print-prompts
import { loadGuide, renderFirstMessage, renderInterviewerPrompt } from "../core/guide";

const guide = loadGuide();
console.log(`# Guide v${guide.version}\n\n## First message\n\n${renderFirstMessage(guide)}\n\n## System prompt\n\n${renderInterviewerPrompt(guide)}`);
