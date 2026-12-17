// spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified"
import { describe, expect, it } from "vitest";
import { declaredIntegrationBranch } from "../src/value/evidence/policy.ts";

describe('declared integration branch and fenced code (spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified")', () => {
  it("reads the declaration after a backtick run whose info string contains a backtick, which opens no fence", () => {
    expect(declaredIntegrationBranch("``` `example` quoted inline, not a fence\nPull requests target `develop`.\n")).toBe("develop");
  });

  it("still hides the declaration inside a real backtick or tilde fence", () => {
    expect(declaredIntegrationBranch("```md\nPull requests target `develop`.\n```\n")).toBeNull();
    expect(declaredIntegrationBranch("~~~ `example`\nPull requests target `develop`.\n~~~\n")).toBeNull();
  });
});
