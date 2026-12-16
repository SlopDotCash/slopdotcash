import { describe, expect, it } from "vitest";
import { parseCargoTestOutput } from "../runners.ts";

describe("parseCargoTestOutput", () => {
  it("reads a test whose name holds non-ASCII letters", () => {
    const assertions = parseCargoTestOutput([
      "test café::test_ü ... ok",
      "test plain::works ... FAILED",
      "test result: FAILED. 1 passed; 1 failed",
    ].join("\n"));
    expect(assertions.map((a) => [a.fullName, a.status])).toEqual([
      ["café::test_ü", "passed"],
      ["plain::works", "failed"],
    ]);
  });
});
