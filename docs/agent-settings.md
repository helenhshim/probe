# ElevenLabs agent settings

Settings for the agents in TDD section 3. No agent IDs or keys here: those live only in `.env.local`.

## Local agent (phase 1)

Created and updated through the API by `scripts/spike/create-agent.mjs` from `scripts/spike/agent-config.mjs`, so the settings are code rather than dashboard clicks. The values below are read back from the API after the update.

| Setting | API field | Value | Status |
|---|---|---|---|
| LLM | `conversation_config.agent.prompt.llm` | `claude-sonnet-5-5` | _pending read-back_ |
| First message | `conversation_config.agent.first_message` | "Thanks for joining. Here is your question: {{question}}" | _pending_ |
| Prompt variables | `{{question}}`, `{{past_gaps}}` | both passed from the start route | _pending_ |
| System tools | `conversation_config.agent.prompt.built_in_tools` | `end_call`, `skip_turn` | _pending_ |
| Turn eagerness | `conversation_config.turn.turn_eagerness` | `patient` | _pending_ |
| Turn timeout | `conversation_config.turn.turn_timeout` | 15 s | _pending_ |
| Soft timeout (filler while the model is slow) | `conversation_config.turn.soft_timeout_config` | 3 s, "Mm-hm." | _pending_ |
| Max duration | `conversation_config.conversation.max_duration_seconds` | 900 | _pending_ |
| Auth required | `platform_settings.auth.enable_auth` | true | _pending_ |
| Audio saving | `platform_settings.privacy.record_voice` | false | _pending_ |
| Retention | `platform_settings.privacy.retention_days` | 0 | _pending_ |
| Delete audio | `platform_settings.privacy.delete_audio` | true | _pending_ |
| Zero Retention Mode | `platform_settings.privacy.zero_retention_mode` | false (not used) | _pending_ |
| Client overrides | `platform_settings.overrides.conversation_config_override` | none enabled | _pending_ |
| Daily call limit | `platform_settings.call_limits.daily_limit` | 50 | _pending_ |

**Deviation from TDD section 3:** the TDD asks for a dashboard screenshot. There is none in the repo on purpose: a screenshot shows the account name, email and agent ID, and an image can't be checked by the privacy grep. The API read-back above replaces it.

## Demo agent (phase 2)

Configured in T8: same settings except max duration 240 s and no prompt variables.
