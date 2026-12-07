import { describe, expect, it } from "vitest";
import { echoKey, forAgent } from "../core/typed";

describe("forAgent", () => {
  it("adds a period when there is no closing punctuation", () => {
    expect(forAgent("  I owned the decision and we shipped it ")).toBe("I owned the decision and we shipped it.");
  });
  it("leaves finished sentences alone", () => {
    for (const s of ["Done.", "Why?", "Great!", "He said \"yes\"", "Ok…"]) expect(forAgent(s)).toBe(s);
  });
  it("returns an empty string for blank input", () => {
    expect(forAgent("   ")).toBe("");
  });
});

describe("echoKey", () => {
  it("matches a reply with and without the added period", () => {
    expect(echoKey("We shipped  it")).toBe(echoKey("we shipped it."));
  });
});
