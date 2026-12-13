// spec/security/program.md, "A program revision needs current owner authority and exact split rules"; spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";
import { type EditorForm, initialForm, programProblem } from "../src/screens/security/settings/editor.ts";
import { published } from "../src/screens/security/settings/fixtures.ts";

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

  it("keeps empty optional lists and padded valid text acceptable", () => {
    expect(programProblem(published, formWith({ excludedDependencies: "", excludedFindings: "", testingPermission: "  Local forks only, please.  " }))).toBeUndefined();
  });
});

describe("profile avatar fallback (spec/frontend/views.md, \"A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login\")", () => {
  it("shows the generated avatar when a source carries an empty avatar address", () => {
    const actor = resolveProfileActor({ login: "alice", actors: [], people: [], member: { id: "7", login: "alice", avatarUrl: "" }, journal: null });
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });

  it("shows the generated avatar when a source carries a whitespace-only avatar address", () => {
    const actor = resolveProfileActor({ login: "alice", actors: [], people: [], member: { id: "7", login: "alice", avatarUrl: "   " }, journal: null });
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });

  it("keeps a real avatar address, trimmed of surrounding space", () => {
    const padded = resolveProfileActor({ login: "alice", actors: [], people: [], member: { id: "7", login: "alice", avatarUrl: "  https://avatars.githubusercontent.com/u/7?size=160  " }, journal: null });
    expect(padded?.avatarUrl).toBe("https://avatars.githubusercontent.com/u/7?size=160");
    const actor = resolveProfileActor({ login: "alice", actors: [], people: [], member: { id: "7", login: "alice", avatarUrl: "https://avatars.githubusercontent.com/u/7?size=160" }, journal: null });
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/u/7?size=160");
  });
});
