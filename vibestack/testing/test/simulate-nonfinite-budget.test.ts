import { describe, expect, it } from "vitest";
import { simulate, type Harness } from "../../simulate.ts";

const harness = {
  memory: { root: "/tmp" },
  model: { name: "demo" },
  files: { "demo.run.qnt": { text: "", key: "" } },
} as unknown as Harness;

describe("simulation budget", () => {
  it("refuses a non-finite trace or sample budget before compiling the harness", async () => {
    await expect(simulate(harness, "inv", 1, Number.NaN, "step", true)).rejects.toThrow("simulation samples must be a positive safe integer");
    await expect(simulate(harness, "inv", Number.NaN, 100)).rejects.toThrow("simulation traces must be a positive safe integer");
    await expect(simulate(harness, "inv", 1, Number.POSITIVE_INFINITY)).rejects.toThrow("simulation samples must be a positive safe integer");
    await expect(simulate(harness, "inv", 1, 100, "step", false, Number.NaN)).rejects.toThrow("simulation steps must be a positive safe integer");
  });
});
