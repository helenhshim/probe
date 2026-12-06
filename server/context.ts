// Real dependencies for the routes. Tests build their own Deps instead.
import Anthropic from "@anthropic-ai/sdk";
import { loadGuide } from "../core/guide";
import { FileStore } from "../store/FileStore";
import type { Deps } from "./session";

export function realDeps(): Deps {
  return {
    env: process.env,
    guide: loadGuide(),
    store: new FileStore(),
    fetch,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => new Date(),
    scoreClient: () => new Anthropic(),
  };
}
