// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isProjectId } from "../src/render/fields.ts";
import { generatedSkillName } from "../src/render/render.ts";

describe("isProjectId", () => {
  it("accepts a project id whose reviewer skill name fits the 64-character skill limit", () => {
    const id = "a".repeat(43);
    expect(isProjectId(id)).toBe(true);
    expect(generatedSkillName("reviewer", id)).toHaveLength(64);
  });

  it("refuses a project id whose reviewer skill name would exceed the skill limit", () => {
    for (const length of [44, 45, 46, 47, 48]) {
      const id = "a".repeat(length);
      expect(generatedSkillName("reviewer", id).length).toBeGreaterThan(64);
      expect(isProjectId(id)).toBe(false);
    }
  });
});
