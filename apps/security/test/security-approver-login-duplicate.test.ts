// spec/security/program.md, "A program revision needs current owner authority and exact split rules"
import { describe, expect, it } from "vitest";
import { repeatedApprover } from "../src/program/manifest.ts";

const citation = `spec/security/program.md, "A program revision needs current owner authority and exact split rules"`;

describe("repeatedApprover", () => {
  it(`refuses an approver named twice in one role (${citation})`, () => {
    expect(repeatedApprover([{ githubId: "1", githubLogin: "Alice" }, { githubId: "2", githubLogin: "bob" }])).toBe(false);
    expect(repeatedApprover([{ githubId: "1", githubLogin: "Alice" }, { githubId: "2", githubLogin: "alice" }])).toBe(true);
    expect(repeatedApprover([{ githubId: "1", githubLogin: "Alice" }, { githubId: "1", githubLogin: "bob" }])).toBe(true);
  });
});
