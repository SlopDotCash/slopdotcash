import { describe, expect, it } from "vitest";
import { parseForgeTestJson } from "../solidity.ts";

describe("parseForgeTestJson", () => {
  it("keeps the summary when a JSON log line follows it", () => {
    const summary = JSON.stringify({ "test/A.t.sol:A": { test_results: { "testOk()": { status: "Success" }, "testBad()": { status: "Failure", reason: "no" } } } });
    const parsed = parseForgeTestJson(`${summary}\n{"note":"done"}`);
    expect(parsed.passed).toBe(1);
    expect(parsed.failed).toBe(1);
    expect(parseForgeTestJson('{"note":"done"}')).toEqual({ passed: 0, failed: 0, skipped: 0, failures: [] });
  });
});
