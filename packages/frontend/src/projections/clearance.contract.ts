// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { vectors } from "../kernels/vectors.ts";
import { type ScanReviewOutcome, scanClearanceView } from "./clearance.ts";

const reviewOf = (primary: ScanReviewOutcome) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: { primary, specialist: null, escalated: false },
    },
  })?.review;

export const completedReviewWithoutVerdictIsNotClear = vectors<ScanReviewOutcome, ReturnType<typeof reviewOf>>(
  [
    [
      { status: "completed", verdict: null, risk: null },
      [
        { tone: "warning", icon: "review", label: "Primary: no verdict" },
        { tone: "info", icon: "note", label: "Slop-side block" },
      ],
    ],
    [
      { status: "completed", verdict: null, risk: "low" },
      [
        { tone: "warning", icon: "review", label: "Primary: no verdict" },
        { tone: "info", icon: "note", label: "Slop-side block" },
      ],
    ],
    [
      { status: "completed", verdict: "no-findings", risk: "low" },
      [
        { tone: "success", icon: "pass", label: "Primary: clear" },
        { tone: "info", icon: "note", label: "Slop-side block" },
      ],
    ],
  ],
  reviewOf,
);

const checksOf = (openFindings: ReadonlyArray<{ readonly category: string; readonly count: number }>) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings,
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  })?.checks;

export const zeroCountFindingsDoNotBlockClearance = vectors<ReadonlyArray<{ readonly category: string; readonly count: number }>, ReturnType<typeof checksOf>>(
  [
    [[{ category: "secret-scan", count: 0 }], [{ tone: "success", icon: "pass", label: "No check flagged" }]],
    [[{ category: "secret-scan", count: 2 }], [{ tone: "danger", icon: "fail", label: "secret scan · 2 high" }]],
  ],
  checksOf,
);
