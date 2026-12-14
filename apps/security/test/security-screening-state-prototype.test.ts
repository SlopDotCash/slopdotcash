// spec/security/intake.md, "Upload and receipt creation have separate durable states"
import { describe, expect, it } from "vitest";
import { screeningOf, type StoredIntake } from "../src/intake/rows.vibe";

function stored(screeningState: string): StoredIntake {
  return {
    submission_id: "ss_test",
    case_id: "case-1",
    received_at: "2026-12-14T00:00:00.000Z",
    report_version: 1,
    screening_state: screeningState,
    screening_started_at: null,
    screening_reason: null,
    routed_at: null,
    reviewed_at: null,
    review_decision: null,
    review_reason: null,
    revision: 1,
  } as StoredIntake;
}

describe("a stored screening state", () => {
  it("names each known phase", () => {
    expect(screeningOf(stored("queued"), 1, []).phase).toBe("Queued");
    expect(screeningOf(stored("spam"), 1, []).phase).toBe("Spam");
  });

  it("reads an unknown state as Unavailable, including Object.prototype names", () => {
    for (const state of ["mystery", "toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(screeningOf(stored(state), 1, []).phase).toBe("Unavailable");
    }
  });
});
