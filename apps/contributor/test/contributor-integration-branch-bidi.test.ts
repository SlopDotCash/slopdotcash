// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isIntegrationBranch } from "../src/render/fields.ts";

describe("isIntegrationBranch bidi controls", () => {
  it("refuses a branch name carrying a direction override", () => {
    expect(isIntegrationBranch("feature/\u202etxt")).toBe(false);
    expect(isIntegrationBranch("feature/\u2066name\u2069")).toBe(false);
    expect(isIntegrationBranch("feature/\u200ename")).toBe(false);
  });

  it("still accepts an ordinary branch name", () => {
    expect(isIntegrationBranch("feature/x-1")).toBe(true);
    expect(isIntegrationBranch("main")).toBe(true);
  });
});
