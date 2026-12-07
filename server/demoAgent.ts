// Settings for the hosted demo's ElevenLabs agent (TDD section 3). A pure function, so a test can
// pin the safety settings. scripts/demo-agent.mts sends it to the API only when told to.
import { renderFirstMessage, renderInterviewerPrompt, type Guide } from "../core/guide";
import { DEFAULT_DAILY_CAP } from "./limiter";
import { DEMO_LIMIT_SEC, INTERVIEWER_MODEL } from "./session";

export const DEMO_AGENT_NAME = "probe-demo";

/** The voice settings to copy from the local agent, so both agents sound the same. IDs stay out of the repo. */
export type Tts = { voice_id: string; model_id?: string; stability?: number; speed?: number; similarity_boost?: number };

export function demoAgentBody(guide: Guide, dailyCap: number = DEFAULT_DAILY_CAP, tts?: Tts) {
  const q = guide.questions.find((x) => x.id === guide.demo_question_id)!;
  // No dynamic variables: the question is fixed in the text, and nothing from the browser can change it.
  const vars = { question: q.text, past_gaps: "" };
  return {
    name: DEMO_AGENT_NAME,
    tags: ["probe", "demo"],
    conversation_config: {
      agent: {
        first_message: renderFirstMessage(guide, vars),
        language: "en",
        disable_first_message_interruptions: false,
        prompt: {
          prompt: renderInterviewerPrompt(guide, vars),
          llm: INTERVIEWER_MODEL,
          built_in_tools: {
            end_call: { type: "system", name: "end_call", description: "", params: { system_tool_type: "end_call" } },
            skip_turn: { type: "system", name: "skip_turn", description: "", params: { system_tool_type: "skip_turn" } },
          },
        },
      },
      ...(tts ? { tts } : {}),
      turn: {
        turn_eagerness: "patient",
        turn_timeout: 5,
        soft_timeout_config: { timeout_seconds: 3, message: "Mm-hm." },
      },
      conversation: { max_duration_seconds: DEMO_LIMIT_SEC },
    },
    platform_settings: {
      auth: { enable_auth: true },
      privacy: { record_voice: false, retention_days: 0, delete_audio: true },
      // A signed URL can start more than one call within 15 minutes (spike finding 5), so the agent
      // itself also stops at the cap, whatever the start route counted.
      call_limits: { daily_limit: dailyCap },
    },
  };
}
