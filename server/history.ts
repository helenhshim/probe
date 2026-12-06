// History routes (TDD section 6). All return 404 unless APP_MODE is exactly "local".
import { CorruptHistoryError } from "../store/FileStore";
import { historyEnabled, type Deps, type Reply } from "./session";

const NOT_FOUND: Reply = { status: 404, body: { error: "Not found." } };

async function guarded(d: Deps, run: () => Promise<Reply>): Promise<Reply> {
  if (!historyEnabled(d.env)) return NOT_FOUND;
  try {
    return await run();
  } catch (e) {
    if (e instanceof CorruptHistoryError) return { status: 500, body: { error: e.message } };
    return { status: 500, body: { error: "Couldn't read or write the history file." } };
  }
}

export const listHistory = (d: Deps) => guarded(d, async () => ({ status: 200, body: await d.store.list() }));

export const deleteSession = (d: Deps, id: string) =>
  guarded(d, async () => {
    await d.store.remove(id);
    return { status: 204, body: null };
  });

export const clearHistory = (d: Deps) =>
  guarded(d, async () => {
    await d.store.clear();
    return { status: 204, body: null };
  });
