import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";
describe("newline failure line", () => {
  it("a failure message stays on one line", () => {
    const line = failureLine(Cause.fail(new Error("first\nforged second")));
    expect(line).not.toContain("\n");
    expect(line).toContain("first forged second");
  });
});
