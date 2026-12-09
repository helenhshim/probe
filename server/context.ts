// Real dependencies for the routes. Tests build their own Deps instead.
import Anthropic from "@anthropic-ai/sdk";
import { loadGuide } from "../core/guide";
import { FileStore } from "../store/FileStore";
import { NullStore } from "../store/NullStore";
import { redisLimiter } from "./limiter";
import { appMode, type Deps } from "./session";

export function realDeps(): Deps {
  const demo = appMode(process.env) === "demo";
  const now = () => new Date();
  return {
    env: process.env,
    guide: loadGuide(),
    // The demo never touches the disk: no FileStore is even constructed.
    store: demo ? new NullStore() : new FileStore(),
    fetch,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now,
    scoreClient: () => new Anthropic(),
    limiter: demo ? redisLimiter({ fetch, env: process.env, now }) : null,
    random: Math.random,
  };
}
