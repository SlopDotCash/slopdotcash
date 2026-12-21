// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { knownCaseIds } from "../src/screens/security/program/summary.ts";

const submissions = [
  { state: "submitted", id: "a", caseId: "case-1" },
  { state: "submitted", id: "b", caseId: "case-1" },
  { state: "submitted", id: "c", caseId: "case-2" },
  { state: "submitted", id: "d", caseId: "  " },
  { state: "abandoned", id: "e", caseId: "case-3" },
];

describe("known case ids", () => {
  it("lists a case named twice once, and a blank id not at all", () => {
    expect(knownCaseIds(submissions as never, null)).toEqual(["case-1", "case-2"]);
  });
  it("still lists distinct cases of shown submissions", () => {
    expect(knownCaseIds(submissions.slice(0, 3) as never, null)).toEqual(["case-1", "case-2"]);
  });
});
