import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const failed = (failureCode: string) => ({ state: "failed", failureCode }) as never;
const screened = (state: string) =>
  ({ intake: { state, canForward: false, routingState: "pending", reviewedAt: null } }) as never;
const notice = (kind: string) => ({ kind, eventKey: "k", subject: "S", actionPath: "/inbox", pointsDisputeReceipt: null }) as never;

describe("prototype-named values read as unknown, not as inherited members", () => {
  it("failure and screening labels fall back", () => {
    for (const code of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(githubSubmissionStatus(failed(code), 0)).toBe("GitHub did not accept the report.");
      expect(submissionStatus(screened(code), 0)).toBe("Unscreened");
    }
    expect(githubSubmissionStatus(failed("forbidden"), 0)).toBe("GitHub refused the report for your account.");
    expect(submissionStatus(screened("queued"), 0)).toBe("Queued");
  });

  it("notice presentation and delivery label fall back without throwing", () => {
    for (const kind of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(noticePresentation(notice(kind))).toEqual({ sender: "S", title: "Notice", action: "Open Inbox" });
      expect(emailDeliveryLabel(kind as never)).toBe(kind);
    }
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });
});
