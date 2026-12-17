// spec/points/census.md, "A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe('claim lines and fenced code (spec/points/census.md, "A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days")', () => {
  it("counts a claim after a backtick run whose info string contains a backtick, which opens no fence", () => {
    expect(hasClaimLine("``` `example` quoted inline, not a fence\nCLAIMING: alice\n", false)).toBe(true);
  });

  it("still hides a claim inside a real backtick or tilde fence", () => {
    expect(hasClaimLine("```md\nCLAIMING: alice\n```\n", false)).toBe(false);
    expect(hasClaimLine("~~~ `example`\nCLAIMING: alice\n~~~\n", false)).toBe(false);
  });
});
