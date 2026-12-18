import { describe, expect, it } from "vitest";
import { verifyCoverage } from "../src/scanner/review/coverage.ts";
const coverage = { "wallet-drainer": "complete", "credential-theft": "complete", "secret-exfiltration": "complete", "unsafe-execution": "complete", "prompt-injection": "complete" };
const evidence = (visibilityGaps: string[]) => ({ review: { status: "completed", reviewer: "astra" }, coverage, visibilityGaps }) as never;
const scope = { kind: "single", supplied: new Set(), elsewhere: new Set(), covered: new Set() } as never;
describe("coverage duplicate gaps", () => {
  it("a visibility gap named twice is kept once", () => {
    expect(verifyCoverage(evidence(["note", "note", "other"]), scope).visibilityGaps).toEqual(["note", "other"]);
    expect(verifyCoverage(evidence(["note", "other"]), scope).visibilityGaps).toEqual(["note", "other"]);
  });
});
