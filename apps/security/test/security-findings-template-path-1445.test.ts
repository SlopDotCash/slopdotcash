// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";

const held = (path: string) => ({ artifacts: [{ state: "held", path }], findings: [] }) as never;

describe("findings location", () => {
  it("reads a held template artifact under a repeated dot-slash path as a template finding", () => {
    expect(findingsLocationOf(held("././slop-skill-template/SKILL.md"))).toBe("template");
    expect(findingsLocationOf(held("/slop-skill-template/SKILL.md"))).toBe("template");
  });

  it("still reads an ordinary repository artifact as a repository finding", () => {
    expect(findingsLocationOf(held("./src/index.ts"))).toBe("repository");
  });
});
