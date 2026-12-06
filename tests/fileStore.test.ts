import { promises as fs } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CorruptHistoryError, FileStore, defaultHistoryPath } from "../store/FileStore";
import { NOW, daysAgo, makeRecord } from "./fixtures";

let dir: string;
let path: string;
const store = () => new FileStore(path, () => NOW);
const onDisk = async () => JSON.parse(await fs.readFile(path, "utf8")).sessions.map((s: { session: { id: string } }) => s.session.id);

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), "vmi-store-"));
  path = join(dir, "nested", "history.json");
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("FileStore", () => {
  it("returns nothing when the file doesn't exist", async () => {
    expect(await store().list()).toEqual([]);
  });

  it("saves, lists newest first, removes and clears", async () => {
    const s = store();
    await s.save(makeRecord({ id: "a", createdAt: daysAgo(2) }));
    await s.save(makeRecord({ id: "b", createdAt: daysAgo(1) }));
    expect((await s.list()).map((r) => r.session.id)).toEqual(["b", "a"]);
    await s.remove("a");
    expect((await s.list()).map((r) => r.session.id)).toEqual(["b"]);
    await s.clear();
    expect(await s.list()).toEqual([]);
  });

  it("replaces a record saved twice with the same id", async () => {
    const s = store();
    await s.save(makeRecord({ id: "a", gaps: ["result"] }));
    await s.save(makeRecord({ id: "a", gaps: ["tradeoff"] }));
    const list = await s.list();
    expect(list).toHaveLength(1);
    expect(list[0].answers[0].gaps).toEqual(["tradeoff"]);
  });

  it("prunes records older than 90 days and removes them from disk", async () => {
    const s = store();
    await fs.mkdir(join(dir, "nested"), { recursive: true });
    const sessions = [
      makeRecord({ id: "fresh", createdAt: daysAgo(10) }),
      makeRecord({ id: "edge", createdAt: daysAgo(90) }),
      makeRecord({ id: "old", createdAt: daysAgo(90.01) }),
      makeRecord({ id: "ancient", createdAt: daysAgo(400) }),
    ];
    await fs.writeFile(path, JSON.stringify({ version: 1, sessions }));
    expect((await s.list()).map((r) => r.session.id)).toEqual(["fresh", "edge"]);
    expect(await onDisk()).toEqual(["fresh", "edge"]);
  });

  it("prunes on save too", async () => {
    await fs.mkdir(join(dir, "nested"), { recursive: true });
    await fs.writeFile(path, JSON.stringify({ version: 1, sessions: [makeRecord({ id: "old", createdAt: daysAgo(120) })] }));
    await store().save(makeRecord({ id: "new" }));
    expect(await onDisk()).toEqual(["new"]);
  });

  it("leaves invalid records out of list() but keeps them on disk", async () => {
    await fs.mkdir(join(dir, "nested"), { recursive: true });
    const bad = { ...makeRecord({ id: "bad" }), person_names: ["Dana Whitfield"] };
    const oldSchema = makeRecord({ id: "old-schema" });
    (oldSchema.answers[0].gaps as string[]) = ["front_loading"];
    await fs.writeFile(path, JSON.stringify({ version: 1, sessions: [makeRecord({ id: "ok" }), bad, oldSchema, 42] }));
    expect((await store().list()).map((r) => r.session.id)).toEqual(["ok"]);
    await store().save(makeRecord({ id: "new" }));
    const raw = JSON.parse(await fs.readFile(path, "utf8")).sessions;
    expect(raw).toHaveLength(5); // ok, new, plus the 3 invalid entries untouched
    expect(raw).toContainEqual(oldSchema);
  });

  it("still prunes invalid records once they are older than 90 days", async () => {
    await fs.mkdir(join(dir, "nested"), { recursive: true });
    const oldSchema = makeRecord({ id: "old-schema", createdAt: daysAgo(100) });
    (oldSchema.answers[0].gaps as string[]) = ["front_loading"];
    await fs.writeFile(path, JSON.stringify({ version: 1, sessions: [makeRecord({ id: "ok" }), oldSchema] }));
    await store().list();
    expect(await onDisk()).toEqual(["ok"]);
  });

  it("refuses to save an invalid record", async () => {
    const bad = { ...makeRecord({ id: "x" }), person_names: ["Dana Whitfield"] };
    await expect(store().save(bad as never)).rejects.toThrow();
  });

  it("throws on a corrupt file and never overwrites it", async () => {
    await fs.mkdir(join(dir, "nested"), { recursive: true });
    await fs.writeFile(path, "{not json");
    await expect(store().list()).rejects.toBeInstanceOf(CorruptHistoryError);
    await expect(store().save(makeRecord({ id: "a" }))).rejects.toBeInstanceOf(CorruptHistoryError);
    expect(await fs.readFile(path, "utf8")).toBe("{not json");
  });

  it("writes atomically with private permissions and leaves no temp files", async () => {
    const s = store();
    await Promise.all(["a", "b", "c", "d"].map((id) => s.save(makeRecord({ id }))));
    expect((await s.list()).map((r) => r.session.id).sort()).toEqual(["a", "b", "c", "d"]);
    expect(await fs.readdir(join(dir, "nested"))).toEqual(["history.json"]);
    expect((await fs.stat(path)).mode & 0o777).toBe(0o600);
    expect((await fs.stat(join(dir, "nested"))).mode & 0o777).toBe(0o700);
  });
});

describe("defaultHistoryPath", () => {
  it("uses HISTORY_PATH when set, else a folder in the home directory", () => {
    expect(defaultHistoryPath({ HISTORY_PATH: "/tmp/x.json" })).toBe("/tmp/x.json");
    expect(defaultHistoryPath({})).toBe(join(homedir(), ".voice-mock-interviewer", "history.json"));
  });
});
