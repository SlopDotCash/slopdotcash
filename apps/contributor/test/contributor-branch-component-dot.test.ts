// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isIntegrationBranch } from "../src/render/fields.ts";

describe("isIntegrationBranch component dot", () => {
  it("refuses a branch whose component ends in a dot", () => {
    expect(isIntegrationBranch("feature./topic")).toBe(false);
    expect(isIntegrationBranch("feature/topic")).toBe(true);
    expect(isIntegrationBranch("feature/topic.lock")).toBe(false);
  });
});
