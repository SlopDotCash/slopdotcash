import { describe, expect, it } from "vitest";
import { counterexampleFile } from "../conform-worker.ts";

describe("counterexampleFile", () => {
  it("names the file by the full trace hash", () => {
    const file = counterexampleFile("test/counterexamples/m", [{ event: "a" }]);
    expect(file).toMatch(/^test\/counterexamples\/m\/[0-9a-f]{64}\.json$/);
    expect(counterexampleFile("saved", [{ event: "a" }])).toBe(counterexampleFile("saved", [{ event: "a" }]));
    expect(counterexampleFile("saved", [{ event: "a" }])).not.toBe(counterexampleFile("saved", [{ event: "b" }]));
    expect(counterexampleFile("saved", [{ n: 1n }])).toMatch(/\/[0-9a-f]{64}\.json$/);
  });
});
