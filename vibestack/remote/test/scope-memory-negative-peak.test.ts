import { describe, expect, it } from "vitest";
import { scopeMemory } from "../box.ts";

describe("scopeMemory", () => {
  it("clamps negative or invalid peak readings to zero", () => {
    expect(scopeMemory("-5", "", "-2")).toMatchObject({ peak: 0, swapped: 0 });
    expect(scopeMemory("garbage", "", "Infinity")).toMatchObject({ peak: 0, swapped: 0 });
  });
  it("keeps real readings and event counts", () => {
    expect(scopeMemory("100", "oom 2\noom_kill 1\nmax 3\n", "25"))
      .toEqual({ peak: 125, swapped: 25, oomKills: 1, limitHits: 2, maxHits: 3 });
  });
});
