// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { poolReadOf } from "../src/screens/projects/history.ts";

describe("pool read recording spelling", () => {
  it("reads a padded status the same as an ordinary one", () => {
    expect(poolReadOf(" Current " as never)).toBe("PoolCurrent");
    expect(poolReadOf("empty" as never)).toBe("PoolCurrent");
    expect(poolReadOf(" Stale " as never)).toBe("PoolStale");
    expect(poolReadOf(" Loading " as never)).toBe("PoolLoading");
    expect(poolReadOf("idle" as never)).toBe("PoolLoading");
    expect(poolReadOf(" Failed " as never)).toBe("PoolFailed");
    expect(poolReadOf(" weird " as never)).toBe("PoolFailed");
    expect(poolReadOf(" " as never)).toBe("PoolFailed");
  });
});
