// spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads"
import { describe, expect, it } from "vitest";
import { resultOf } from "../src/screens/admin/vetting.ts";

const assessment = (pad: (value: string) => string) => ({
  result: {
    environment: { runId: pad("run-2") },
    telemetry: { visibilityGaps: [pad("no-logs"), "no-logs", "  "], tamperDetected: true },
    scan: { runId: pad("run-9") },
    reusedAssessmentId: pad("assess-0"),
    coverage: { [pad("deps")]: { state: pad("complete"), items: 2 } },
    checks: { [pad("lint")]: pad("passed") },
    visibilityGaps: [pad("no-network")],
    artifacts: [{ sha256: pad("abc123"), path: pad("src/index.ts"), type: pad("source"), state: pad("stored"), analysis: pad("clean") }],
    findings: [{ severity: pad("high"), category: pad("secret"), summary: pad("Found one") }],
    confirmation: { basis: pad("Admission scan"), rule: pad("rule-1") },
  },
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("assessment result recording spelling", () => {
  it("reads a padded result the same as an ordinary one", () => {
    expect(resultOf(assessment(padded))).toEqual(resultOf(assessment(plain)));
    const read = resultOf(assessment(plain));
    expect(read.kind).toBe("read");
    if (read.kind === "read") {
      expect(read.result.scan).toEqual({ runId: "run-9" });
      expect(read.result.telemetry?.visibilityGaps).toEqual(["no-logs"]);
      expect(read.result.coverage).toEqual({ deps: { state: "complete", items: 2 } });
      expect(read.result.confirmation).toEqual({ basis: "Admission scan", rule: "rule-1" });
    }
  });

  it("drops blank runs instead of letting them hide real ones", () => {
    const blank = { result: { scan: { runId: "   " }, environment: { runId: " run-2 " }, reusedAssessmentId: "  ", artifacts: [], findings: [], confirmation: null } } as never;
    const read = resultOf(blank);
    expect(read.kind).toBe("read");
    if (read.kind === "read") {
      expect(read.result.scan).toBeUndefined();
      expect(read.result.environment).toEqual({ runId: "run-2" });
      expect(read.result.reusedAssessmentId).toBeNull();
    }
    expect(resultOf({ result: null } as never)).toEqual({ kind: "none" });
    expect(resultOf({ result: { artifacts: "nope" } } as never)).toEqual({ kind: "unreadable" });
  });
});
