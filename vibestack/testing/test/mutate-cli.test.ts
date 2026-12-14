import { describe, expect, it } from "vitest";
import { mutateSpec, runMutateCommand } from "../../mutate.ts";

describe("mutate --samples validation", () => {
  it("refuses a non-positive-integer sample count as a usage error, before touching the spec", async () => {
    for (const args of [["x.md", "--samples", "abc"], ["x.md", "--samples=-5"], ["x.md", "--samples=0"], ["x.md", "--samples=2.5"], ["x.md", "--samples="], ["x.md", "--samples"]]) {
      await expect(runMutateCommand(args)).rejects.toThrow(/usage: vibestack mutate/);
    }
    await expect(mutateSpec("x.md", { samples: Number.NaN })).rejects.toThrow(/samples must be a positive integer/);
  });
});
