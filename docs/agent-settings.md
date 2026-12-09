# ElevenLabs agent settings

Settings for the agents in TDD section 3. No agent IDs or keys here: those live only in `.env.local`.

## Local agent (phase 1)

Created and updated through the API by `scripts/spike/create-agent.mjs` from `scripts/spike/agent-config.mjs`, so the settings are code rather than dashboard clicks. The values below were read back from the API after the update on 2026-12-05.

| Setting | API field | Value | Status |
|---|---|---|---|
| LLM | `conversation_config.agent.prompt.llm` | `claude-sonnet-5-5` | read back |
| First message | `conversation_config.agent.first_message` | "Thanks for joining. Here is your question: {{question}}" | read back |
| Prompt variables | `{{question}}`, `{{past_gaps}}` | both passed from the start route | read back |
| System tools | `conversation_config.agent.prompt.built_in_tools` | `end_call`, `skip_turn` | read back |
| Turn eagerness | `conversation_config.turn.turn_eagerness` | `patient` | read back |
| Turn timeout | `conversation_config.turn.turn_timeout` | 5 s (15 s at first, then 8 s after voice run 1, then 5 s set by the owner) | read back |
| Soft timeout (filler while the model is slow) | `conversation_config.turn.soft_timeout_config` | 3 s, "Mm-hm." | read back |
| Max duration | `conversation_config.conversation.max_duration_seconds` | 900 | read back |
| Auth required | `platform_settings.auth.enable_auth` | true | read back |
| Audio saving | `platform_settings.privacy.record_voice` | false | read back |
| Retention | `platform_settings.privacy.retention_days` | 0 | read back |
| Delete audio | `platform_settings.privacy.delete_audio` | true | read back |
| Zero Retention Mode | `platform_settings.privacy.zero_retention_mode` | false (not used) | read back |
| Client overrides | `platform_settings.overrides.conversation_config_override` | none enabled except `conversation.text_only` (ElevenLabs default; can only turn audio off) | read back |
| Daily call limit | `platform_settings.call_limits.daily_limit` | 50 | read back |

**Deviation from TDD section 3:** the TDD asks for a dashboard screenshot. There is none in the repo on purpose: a screenshot shows the account name, email and agent ID, and an image can't be checked by the privacy grep. The API read-back above replaces it.

## Demo agent (phase 2)

Created and updated by `npm run demo-agent -- --apply` from the same guide as the local agent (`server/demoAgent.ts`; a plain `npm run demo-agent` is a dry run). Same settings as the local agent except:

| Setting | API field | Value |
|---|---|---|
| Max duration | `conversation_config.conversation.max_duration_seconds` | 240 |
| Prompt variables | `question_id` only | The prompt lists all 7 guide questions keyed by ID and asks the one matching `{{question_id}}`, else the fallback (`demo_question_id`). The server picks the ID and the page passes it, but anyone holding a signed URL can set it, so the prompt treats it as a lookup key, never as an instruction |
| First message | fixed text, no variables | "Thanks for joining. This is a short mock interview with one question. Say ready when you'd like to hear it." The model asks the question on the candidate's first reply, so no variable is read aloud. Rule 1 of the prompt is adjusted to match |
| Daily call limit | `platform_settings.call_limits.daily_limit` | 15 (equals `DEMO_DAILY_CAP`) |

Why the daily limit matters: a signed URL can start more than one call within its 15 minutes (spike finding 5). The start route counts one slot per signed URL, so the agent's own limit and 240 s cap are the backstop.
