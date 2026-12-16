import { describe, expect, it } from "vitest";
import { parseHalmosOutput } from "../solidity.ts";

describe("parseHalmosOutput counterexample detail", () => {
  it("keeps the counterexample block that precedes the FAIL line", () => {
    const result = parseHalmosOutput([
      "Running 1 tests for test/Symbolic.t.sol:SymbolicTest",
      "Counterexample:",
      "    p_amount_uint256 = 0x0000000000000001",
      "[FAIL] check_transfer(uint256) (paths: 3, time: 0.10s, bounds: [])",
      "Symbolic test result: 0 passed; 1 failed; time: 0.15s",
    ].join("\n"));
    expect(result.ok).toBe(false);
    expect(result.failed).toBe(1);
    expect(result.counterexamples).toHaveLength(1);
    expect(result.counterexamples[0]?.test).toBe("check_transfer");
    expect(result.counterexamples[0]?.detail).toContain("p_amount_uint256 = 0x0000000000000001");
  });
  it("still counts passes and following detail lines", () => {
    expect(parseHalmosOutput("[PASS] check_ok(uint256) (paths: 1, time: 0.01s)")).toMatchObject({ ok: true, passed: 1, failed: 0 });
    const result = parseHalmosOutput("[FAIL] check_bad(uint256)\n    Counterexample: p_x = 1");
    expect(result.counterexamples[0]?.detail).toContain("p_x = 1");
  });
});
