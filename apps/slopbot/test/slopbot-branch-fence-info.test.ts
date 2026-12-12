// spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified"
import { describe, expect, it } from "vitest";
import { declaredIntegrationBranch } from "../src/value/evidence/policy.ts";

describe("declaredIntegrationBranch", () => {
  it("does not treat a backtick run whose info string contains a backtick as a fence opener", () => {
    expect(
      declaredIntegrationBranch("``` `pnpm test` output quoted inline, not a fence\n\nPull requests target `develop`.\n"),
    ).toBe("develop");
    expect(
      declaredIntegrationBranch("~~~ `pnpm test`\nPull requests target `develop`.\n~~~\n"),
    ).toBeNull();
    expect(
      declaredIntegrationBranch("```md\nPull requests target `develop`.\n```\n"),
    ).toBeNull();
  });
});
