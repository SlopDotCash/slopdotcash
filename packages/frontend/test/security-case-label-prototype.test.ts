// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import {
  eventLabel,
  receiptPresentation,
  relatedPartyPresentation,
  severityPresentation,
  submissionPresentation,
} from "../src/screens/security/cases/labels.ts";

describe("security case labels", () => {
  it("labels known states and falls back for unknown ones", () => {
    expect(receiptPresentation("confirmed")).toEqual({ tone: "Positive", icon: "Dot", label: "Confirmed" });
    expect(receiptPresentation("some-new-state")).toEqual({ tone: "Neutral", icon: "Dot", label: "some-new-state" });
    expect(eventLabel("triage")).toBe("Triage");
  });

  it("does not resolve an unknown state through Object.prototype", () => {
    for (const state of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(receiptPresentation(state)).toEqual({ tone: "Neutral", icon: "Dot", label: state });
      expect(submissionPresentation({ submissionState: state, receivedAtSource: "elsewhere" })).toEqual({
        tone: "Neutral",
        icon: "Clock",
        label: state,
      });
      expect(relatedPartyPresentation(state)).toEqual({ tone: "Neutral", icon: "Dot", label: state });
      expect(severityPresentation(state)).toEqual({ tone: "Neutral", icon: "Dot", label: state });
      expect(eventLabel(state)).toBe(state);
    }
  });
});
