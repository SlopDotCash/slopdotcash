// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, it } from "vitest";
import { evidenceHref, evidenceRunOf } from "../src/screens/admin/vetting.ts";

const assessment = (pad: (value: string) => string) => ({ id: pad("assess-1") }) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("evidence run recording spelling", () => {
  it("links a padded evidence run the same as an ordinary one", () => {
    const scan = (pad: (value: string) => string) => ({ scan: { runId: pad("run-9") }, reusedAssessmentId: pad("assess-0") }) as never;
    expect(evidenceRunOf(assessment(padded), scan(padded))).toEqual(evidenceRunOf(assessment(plain), scan(plain)));
    expect(evidenceRunOf(assessment(plain), scan(plain))).toEqual({ assessmentId: "assess-0", runId: "run-9" });
    expect(evidenceHref({ assessmentId: " assess-0 ", runId: " run-9 " }))
      .toBe("/vetting-evidence?assessmentId=assess-0&runId=run-9");
  });

  it("falls back past blank identifiers instead of linking to them", () => {
    expect(evidenceRunOf(assessment(padded), { scan: { runId: " run-9 " }, reusedAssessmentId: "   " } as never))
      .toEqual({ assessmentId: "assess-1", runId: "run-9" });
    expect(evidenceRunOf(assessment(padded), { scan: { runId: "   " }, environment: { runId: " run-2 " } } as never))
      .toEqual({ assessmentId: "assess-1", runId: "run-2" });
    expect(evidenceRunOf(assessment(plain), {} as never)).toBeUndefined();
  });
});
