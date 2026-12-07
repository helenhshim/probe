// Demo store (TDD section 5): list returns nothing, everything else does nothing.
// This is how "the demo saves nothing" is enforced in code. It never touches the disk.
import type { SessionRecord } from "../core/schema";
import type { HistoryStore } from "./HistoryStore";

export class NullStore implements HistoryStore {
  async list(): Promise<SessionRecord[]> {
    return [];
  }
  async save(): Promise<void> {}
  async remove(): Promise<void> {}
  async clear(): Promise<void> {}
}
