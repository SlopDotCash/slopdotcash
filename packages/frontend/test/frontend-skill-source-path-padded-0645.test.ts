// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"; spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { skillPreviews } from "../src/screens/setup/fields/skillFiles.ts";

const registry = {} as Parameters<typeof skillPreviews>[1];

describe("committed skill previews", () => {
  it("reads a padded source path as the path", () => {
    expect(skillPreviews({ skill: { sourcePath: " skills/project/SKILL.md " } }, registry)).toEqual({ kind: "committed", sourcePath: "skills/project/SKILL.md" });
    expect(skillPreviews({ skill: { sourcePath: "   " } }, registry)).toEqual({ kind: "committed", sourcePath: "" });
  });
});
