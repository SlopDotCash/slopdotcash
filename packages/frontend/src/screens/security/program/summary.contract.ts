// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { vectors } from "../../../kernels/vectors.ts";
import { githubSubmissionStatus, submissionStatus } from "./summary.ts";

export const screeningLabelsFallBackToUnscreened = vectors<string, string>(
  [
    ["queued", "Queued"],
    ["spam", "Held"],
    ["constructor", "Unscreened"],
    ["__proto__", "Unscreened"],
    ["unknown-state", "Unscreened"],
  ],
  (state) =>
    submissionStatus(
      {
        state: "submitted",
        intake: { canForward: false, routingState: "pending", reviewedAt: null, state, canRetryScreening: false, canReview: false, canRevise: false },
      } as unknown as Parameters<typeof submissionStatus>[0],
      0,
    ),
);

export const failureLabelsFallBackToTheGenericRefusal = vectors<string, string>(
  [
    ["forbidden", "GitHub refused the report for your account."],
    ["constructor", "GitHub did not accept the report."],
    ["toString", "GitHub did not accept the report."],
    ["unknown-code", "GitHub did not accept the report."],
  ],
  (failureCode) => githubSubmissionStatus({ state: "failed", failureCode } as unknown as Parameters<typeof githubSubmissionStatus>[0], 0),
);
