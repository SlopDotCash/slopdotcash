// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { clearanceFor, poolReadOf } from "../src/screens/projects/history.ts";

describe("history status recording spelling", () => {
  it("reads a padded status the same as an ordinary one", () => {
    expect(poolReadOf(" current " as never)).toBe("PoolCurrent");
    expect(poolReadOf("Current")).toBe("PoolCurrent");
    expect(poolReadOf(" STALE " as never)).toBe("PoolStale");
    expect(clearanceFor(" current " as never, true)).toBe("ready");
    expect(clearanceFor(" Loading " as never, true)).toBe("loading");
  });

  it("still reads a failed status as failed", () => {
    expect(poolReadOf(" Failed " as never)).toBe("PoolFailed");
    expect(clearanceFor("failed" as never, true)).toBe("error");
    expect(clearanceFor("Current", false)).toBe("blocked");
  });
});
