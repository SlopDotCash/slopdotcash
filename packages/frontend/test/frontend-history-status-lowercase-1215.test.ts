import { describe, expect, it } from "vitest";
import { clearanceFor, poolReadOf } from "../src/screens/projects/history.ts";

const status = (value: string) => value as never;

describe("a project history status recorded in lowercase", () => {
  it("still reads as its own pool state", () => {
    expect(poolReadOf(status("current"))).toBe("PoolCurrent");
    expect(poolReadOf(status("STALE"))).toBe("PoolStale");
    expect(poolReadOf(status(" loading "))).toBe("PoolLoading");
    expect(poolReadOf(status("Current"))).toBe("PoolCurrent");
    expect(poolReadOf(status("denied"))).toBe("PoolFailed");
  });
  it("still reads as its own clearance", () => {
    expect(clearanceFor(status("stale"), true)).toBe("ready");
    expect(clearanceFor(status("current"), false)).toBe("blocked");
    expect(clearanceFor(status("EMPTY"), true)).toBe("ready");
    expect(clearanceFor(status("failed"), true)).toBe("error");
  });
});
