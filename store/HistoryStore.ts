// Where session history lives. Routes only ever see this interface (TDD section 5).
import type { SessionRecord } from "../core/schema";

export interface HistoryStore {
  /** Valid records only, newest first, older than 90 days removed. */
  list(): Promise<SessionRecord[]>;
  save(record: SessionRecord): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export const RETENTION_DAYS = 90;
