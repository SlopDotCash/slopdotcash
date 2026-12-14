import { assert, describe, it } from "@effect/vitest";
import { findingsLocationOf, quarantinedScanMessage } from "../src/admission/summary.ts";

const result = (findings: ReadonlyArray<unknown>, artifacts: ReadonlyArray<unknown>) =>
  ({ findings, artifacts, modelReviews: [{ status: "completed" }] }) as never;

describe("admission summary findings location", () => {
  it('does not blame findings when a held artifact blocks with zero findings (spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads")', () => {
    const heldOnly = result([], [{ path: "src/a.ts", state: "held" }]);
    const released = result([], [{ path: "src/a.ts", state: "released" }]);
    const realFinding = result(
      [{ severity: "high", category: "x", evidence: "src/a.ts:1" }],
      [{ path: "src/a.ts", state: "held" }],
    );
    assert.deepStrictEqual(
      {
        heldLocation: findingsLocationOf(heldOnly),
        heldMessage: quarantinedScanMessage("2026-12-14T00:00:00.000Z", heldOnly),
        releasedLocation: findingsLocationOf(released),
        findingLocation: findingsLocationOf(realFinding),
      },
      {
        heldLocation: undefined,
        heldMessage: "The last scan finished, but it did not establish clearance. A held artifact was not released.",
        releasedLocation: undefined,
        findingLocation: "repository",
      },
    );
  });
});
