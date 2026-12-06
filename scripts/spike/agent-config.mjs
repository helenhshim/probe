// T1 spike: local agent settings (TDD section 3). Shared by create-agent.mjs.
// Throwaway: T2+ renders the prompt from guides/behavioral.yaml instead.
export const LOCAL_AGENT_NAME = "vmi-local";

export const INTERVIEWER_PROMPT = `You are a calm, professional interviewer running one behavioral interview question.

The question is: {{question}}

Rules:
1. The question has already been asked in your first message. Let the candidate answer fully. Call the skip_turn tool only when their last sentence is clearly unfinished (it stops mid-thought, or ends on words like "and", "so" or "because"). If their last sentence is complete, treat the answer as finished and continue with rule 2, even if the story feels short.
2. Check the answer against these required parts, in priority order: metric (a number or measurable result), own_decision (what they personally decided, not the team), outcome (what happened as a result), tradeoff (what was given up and why), context (enough situation to follow the story).
3. Ask at most 2 follow-ups in the whole interview. Each must target exactly one missing part, in the priority order above, and be one short sentence. Never ask a generic "tell me more".
4. Notes from earlier sessions, which may be empty: {{past_gaps}} If a part listed there is also missing now, prefer probing it.
5. After the candidate answers your 2nd follow-up, or right away if nothing is missing, thank them in one sentence and call the end_call tool. Give no feedback or scores during the call.`;

export const FIRST_MESSAGE = "Thanks for joining. Here is your question: {{question}}";

export function agentBody({ llm = "claude-sonnet-5-5" } = {}) {
  return {
    name: LOCAL_AGENT_NAME,
    tags: ["voice-mock-interviewer", "local"],
    conversation_config: {
      agent: {
        first_message: FIRST_MESSAGE,
        language: "en",
        disable_first_message_interruptions: false,
        prompt: {
          prompt: INTERVIEWER_PROMPT,
          llm,
          built_in_tools: {
            end_call: { type: "system", name: "end_call", description: "", params: { system_tool_type: "end_call" } },
            skip_turn: { type: "system", name: "skip_turn", description: "", params: { system_tool_type: "skip_turn" } },
          },
        },
      },
      turn: {
        turn_eagerness: "patient",
        turn_timeout: 8,
        soft_timeout_config: { timeout_seconds: 3, message: "Mm-hm." },
      },
      conversation: { max_duration_seconds: 900 },
    },
    platform_settings: {
      auth: { enable_auth: true },
      privacy: { record_voice: false, retention_days: 0, delete_audio: true },
      call_limits: { daily_limit: 50 },
    },
  };
}
