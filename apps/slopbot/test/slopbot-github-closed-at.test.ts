// spec/slopbot/closeAttempt.md, "Only GitHub's own close event confirms and only a definitive refusal releases"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { githubClosedAt } from "../src/closeAttempt/github.vibe";

describe("githubClosedAt", () => {
  it("an impossible close date confirms nothing instead of rolling into the next month", async () => {
    expect(await Effect.runPromise(githubClosedAt("2026-02-30T00:00:00Z"))).toBeUndefined();
    expect(await Effect.runPromise(githubClosedAt("2026-04-31T12:00:00.500Z"))).toBeUndefined();
    expect(await Effect.runPromise(githubClosedAt("2026-01-01T24:00:00Z"))).toBeUndefined();
    expect(await Effect.runPromise(githubClosedAt(null))).toBeUndefined();
  });
  it("still reads a real GitHub close instant", async () => {
    expect(await Effect.runPromise(githubClosedAt("2028-02-29T12:00:00Z"))).toBe("2028-02-29T12:00:00.000Z");
    expect(await Effect.runPromise(githubClosedAt("2026-11-10T00:00:00.500Z"))).toBe("2026-11-10T00:00:00.500Z");
  });
});
