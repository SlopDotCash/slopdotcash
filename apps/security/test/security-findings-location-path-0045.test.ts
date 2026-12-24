// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";

const located = (evidence: string) =>
  findingsLocationOf({ artifacts: [], findings: [{ evidence }] } as unknown as Parameters<typeof findingsLocationOf>[0]);

describe("findings location", () => {
  it("names the repository for evidence in a bracketed, scoped or grouped path (spec/security/admission.md, \"The outcome and the per-assessment record are what enforcement reads\")", () => {
    expect(located("app/[id]/page.tsx:12")).toBe("repository");
    expect(located("@scope/pkg/(group)/foo+bar.ts:3")).toBe("repository");
    expect(located("src/index.ts:1")).toBe("repository");
  });

  it("names the template for the same path under the template prefix, and stays unknown for free text", () => {
    expect(located("slop-skill-template/app/[id]/page.tsx:12")).toBe("template");
    expect(located("not a path at all")).toBe("unknown");
  });
});
