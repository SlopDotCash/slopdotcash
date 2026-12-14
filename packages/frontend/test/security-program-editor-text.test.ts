// spec/security/program.md, "A program revision needs current owner authority and exact split rules"; spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { type EditorForm, initialForm, programProblem, proposedProgram } from "../src/screens/security/settings/editor.ts";
import { actor, published } from "../src/screens/security/settings/fixtures.ts";

const formWith = (text: Partial<EditorForm["text"]>): EditorForm => {
  const form = initialForm(published);
  return { ...form, text: { ...form.text, ...text } };
};

describe("security program editor text", () => {
  it("accepts the published terms unchanged", () => {
    expect(programProblem(published, formWith({}))).toBeUndefined();
  });

  it.each([
    [{ testingPermission: " ".repeat(12) }, "Check the test rules text."],
    [{ disclosure: "  too short  " }, "Check the disclosure text."],
    [{ includedAssets: "  \n  " }, "Check the covered assets list."],
    [{ includedAssets: "a" }, "Check the covered assets list."],
    [{ includedAssets: Array.from({ length: 51 }, (_, index) => `asset ${index}`).join("\n") }, "Check the covered assets list."],
    [{ excludedFindings: "Rounding dust\nrounding dust" }, "Check the also does not qualify list."],
  ] as const)("refuses text the terms validation would reject after trimming: %j", (text, expected) => {
    expect(programProblem(published, formWith(text))).toBe(expected);
  });

  it("reads a pasted source commit in either hex case and refuses a malformed one", () => {
    const commit = "4f2c9a1e7b3d5c8f0a6e2b4d9c1f3a5e7b8d0c2e";
    const form = { ...initialForm(published), commit: ` ${commit.toUpperCase()} ` };
    expect(programProblem(published, form)).toBeUndefined();
    const proposed = proposedProgram(published, form, actor) as { scope: { sourceRevisions: Array<{ commit: string }> } };
    expect(proposed.scope.sourceRevisions[0]?.commit).toBe(commit);
    expect(programProblem(published, { ...form, commit: commit.slice(1) })).toBe("Check the source commit.");
    expect(programProblem(published, { ...form, commit: `${commit.slice(1)}g` })).toBe("Check the source commit.");
  });

  it("keeps empty optional lists and padded valid text acceptable", () => {
    expect(programProblem(published, formWith({ excludedDependencies: "", excludedFindings: "", testingPermission: "  Local forks only, please.  " }))).toBeUndefined();
  });
});
