// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { inboxMime } from "../src/notify/mime.ts";

const mailWithAttempt = (attempt: number) =>
  inboxMime({
    from: "notify@slop.cash",
    to: "user@example.com",
    subject: "Notice",
    date: "Sat, 05 Dec 2026 00:00:00 +0000",
    deliveryId: "del-1",
    attempt,
    text: "Hello",
    unsubscribeUrl: "",
  });

describe("inboxMime attempt", () => {
  it("publishes a whole-number attempt unchanged", () => {
    expect(mailWithAttempt(0)).toContain("Message-ID: <slop-notice-del-1-0@slop.cash>");
    expect(mailWithAttempt(2)).toContain("Message-ID: <slop-notice-del-1-2@slop.cash>");
  });

  it("never publishes a fractional, negative or non-finite attempt as another attempt", () => {
    for (const attempt of [1.5, 1.9, 10.5, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const raw = mailWithAttempt(attempt);
      expect(raw).toContain("Message-ID: <slop-notice-del-1-invalid@slop.cash>");
      expect(raw).not.toContain("\u0000");
    }
  });
});
