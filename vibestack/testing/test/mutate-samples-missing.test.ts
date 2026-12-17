import { describe, expect, it } from "vitest";
import { runMutateCommand } from "../../mutate.ts";

describe("mutate --samples", () => {
  it("says the option needs a value when none follows", async () => {
    await expect(runMutateCommand(["spec", "--samples"])).rejects.toThrow("--samples needs a value");
  });
});
