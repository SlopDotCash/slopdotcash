import { describe, expect, it } from "vitest";
import { elapsed } from "../src/page/Build.tsx";

describe("elapsed", () => {
  it("a job finished before it started does not show a negative time", () => {
    expect(elapsed({ started: 10_000, finished: 5_000 } as never, 20_000)).toBe("0s");
    expect(elapsed({ started: 0, finished: 65_000 } as never, 0)).toBe("1m 5s");
    expect(elapsed({ started: 0 } as never, 3_000)).toBe("3s");
  });
});
