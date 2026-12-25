import { describe, expect, it } from "vitest";
import { reviewContent, reviewDecision } from "../src/kernels/scoring/reviewBody.ts";

describe("a review state recorded in another spelling", () => {
  it("still reads as its decision", () => {
    expect(reviewDecision("changes-requested" as never)).toBe("ChangesRequestedDecision");
    expect(reviewDecision("Changes Requested" as never)).toBe("ChangesRequestedDecision");
    expect(reviewDecision("approved" as never)).toBe("ApprovedDecision");
    expect(reviewDecision("commented" as never)).toBe("CommentedOnly");
    expect(reviewDecision("dismissed" as never)).toBe("DismissedReview");
    expect(reviewDecision("pending" as never)).toBe("PendingReview");
    expect(reviewDecision("CHANGES_REQUESTED")).toBe("ChangesRequestedDecision");
    expect(reviewContent({ author: null, state: "approved", submittedAt: 0, body: "looks good, thank you", inlineCommentCount: 0 } as never).decision).toBe("ApprovedDecision");
  });
});
