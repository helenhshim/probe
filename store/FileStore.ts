// Phase 1 store: one JSON file outside the repo, written atomically (TDD section 5).
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { SessionRecord } from "../core/schema";
import { RETENTION_DAYS, type HistoryStore } from "./HistoryStore";

const DAY_MS = 24 * 60 * 60 * 1000;

export function defaultHistoryPath(env: Record<string, string | undefined> = process.env): string {
  return env.HISTORY_PATH || join(homedir(), ".voice-mock-interviewer", "history.json");
}

type FileShape = { version: 1; sessions: unknown[] };

export class CorruptHistoryError extends Error {
  constructor(path: string, cause: unknown) {
    super(`history file at ${path} is not valid JSON; leaving it untouched`, { cause });
    this.name = "CorruptHistoryError";
  }
}

/**
 * Reads and writes the history file.
 * - Writes go to a temp file in the same folder, then rename, so a crash never leaves half a file.
 * - The folder is created with mode 0700 and the file with 0600.
 * - Every read drops records older than 90 days and rewrites the file, so pruned
 *   records are gone from disk, not just hidden.
 * - Records that fail validation (for example after a schema change) are left out of list()
 *   but kept on disk as they are, so a schema change never deletes history. They are still
 *   removed once older than 90 days, and by clear().
 * - A file that isn't valid JSON throws CorruptHistoryError and is never overwritten.
 */
export class FileStore implements HistoryStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly path: string = defaultHistoryPath(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(): Promise<SessionRecord[]> {
    return this.serial(async () => {
      const { kept, invalid, changed } = await this.readPruned();
      if (changed) await this.write(kept, invalid);
      return [...kept].sort((a, b) => Date.parse(b.session.created_at) - Date.parse(a.session.created_at));
    });
  }

  async save(record: SessionRecord): Promise<void> {
    const valid = SessionRecord.parse(record);
    await this.serial(async () => {
      const { kept, invalid } = await this.readPruned();
      await this.write([...kept.filter((r) => r.session.id !== valid.session.id), valid], invalid);
    });
  }

  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const { kept, invalid } = await this.readPruned();
      await this.write(kept.filter((r) => r.session.id !== id), invalid);
    });
  }

  clear(): Promise<void> {
    return this.serial(() => this.write([]));
  }

  /** One operation at a time within this process. */
  private serial<T>(op: () => Promise<T>): Promise<T> {
    const run = this.queue.then(op, op);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async readRaw(): Promise<unknown[]> {
    let text: string;
    try {
      text = await fs.readFile(this.path, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new CorruptHistoryError(this.path, err);
    }
    const sessions = (data as Partial<FileShape> | null)?.sessions;
    if (!Array.isArray(sessions)) throw new CorruptHistoryError(this.path, new Error("no sessions array"));
    return sessions;
  }

  private async readPruned(): Promise<{ kept: SessionRecord[]; invalid: unknown[]; changed: boolean }> {
    const raw = await this.readRaw();
    const cutoff = this.now().getTime() - RETENTION_DAYS * DAY_MS;
    const kept: SessionRecord[] = [];
    const invalid: unknown[] = [];
    let pruned = 0;
    for (const entry of raw) {
      const parsed = SessionRecord.safeParse(entry);
      const createdAt = parsed.success
        ? parsed.data.session.created_at
        : (entry as { session?: { created_at?: unknown } } | null)?.session?.created_at;
      const time = typeof createdAt === "string" ? Date.parse(createdAt) : NaN;
      if (time < cutoff) pruned += 1;
      else if (parsed.success) kept.push(parsed.data);
      else invalid.push(entry);
    }
    return { kept, invalid, changed: pruned > 0 };
  }

  private async write(sessions: SessionRecord[], invalid: unknown[] = []): Promise<void> {
    const dir = dirname(this.path);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = join(dir, `.history.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
    const body: FileShape = { version: 1, sessions: [...sessions, ...invalid] };
    try {
      await fs.writeFile(tmp, JSON.stringify(body, null, 2) + "\n", { mode: 0o600, flag: "wx" });
      await fs.rename(tmp, this.path);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }
}
