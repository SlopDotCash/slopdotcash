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

const coverageOf = (visibilityGaps: ReadonlyArray<string>) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps,
      openFindings: [],
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  })?.coverage;

export const missingReviewCoverageIsNamedLikePartialCoverage = vectors<ReadonlyArray<string>, ReturnType<typeof coverageOf>>(
  [
    [
      ["primary:promptInjection:missing", "specialist:credentialTheft:partial"],
      [
        { tone: "warning", icon: "partial", label: "Primary: prompt injection missing" },
        { tone: "warning", icon: "partial", label: "Specialist: credential theft partial" },
      ],
    ],
  ],
  coverageOf,
);
