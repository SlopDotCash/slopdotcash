// spec/contributor/rendering.md, "Substitution is one pass over the four published placeholders and any other SLOP placeholder refuses"
import { describe, expect, it } from "vitest";
import { substitute } from "../src/render/renderText.ts";

const values = {
  skillName: "contribute-to-example",
  projectId: "example",
  repository: "acme/example",
  integrationBranch: "develop",
};

describe("substitute", () => {
  it("does not refuse literal braces that only form a placeholder opening across a substituted token", () => {
    expect(substitute("{{{SLOP_SKILL_NAME}}{SLOP_NOTE}", values)).toEqual({
      kind: "substituted",
      text: "{contribute-to-example{SLOP_NOTE}",
    });
  });

  it("still refuses a contiguous unknown SLOP placeholder", () => {
    expect(substitute("{{SLOP_NOTE}}", values)).toEqual({ kind: "refusedPlaceholder" });
  });
});
