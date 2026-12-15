// spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified"
import { describe, expect, it } from "vitest";
import { declaredIntegrationBranch } from "../src/value/evidence/policy.ts";

describe("declared branch valid", () => {
  it("names no branch git cannot create", () => {
    expect(declaredIntegrationBranch("Pull requests target `my branch`.")).toBeNull();
    expect(declaredIntegrationBranch("Pull requests target `a..b`.")).toBeNull();
    expect(declaredIntegrationBranch("Pull requests target `-x`.")).toBeNull();
    expect(declaredIntegrationBranch("Pull requests target `a/b.lock`.")).toBeNull();
  });
  it("still reads a real branch", () => {
    expect(declaredIntegrationBranch("Pull requests target `main`.")).toBe("main");
    expect(declaredIntegrationBranch("Pull requests target `feature/x-1`.")).toBe("feature/x-1");
  });
});
