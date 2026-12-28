// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { decimal, inboxMime } from "../src/notify/mime.ts";

const citation = 'spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"';
const mail = (attempt: number) => inboxMime({
  from: "notify@slop.cash", to: "user@example.com", subject: "Hello",
  date: "Sat, 05 Dec 2026 00:00:00 +0000", deliveryId: "del-1",
  attempt, text: "Hello", unsubscribeUrl: "",
});

describe("mail attempt decimal", () => {
  it(`renders a safe non-negative integer attempt unchanged (${citation})`, () => {
    expect(decimal(0)).toBe("0");
    expect(decimal(12)).toBe("12");
    expect(mail(2)).toContain("Message-ID: <slop-notice-del-1-2@slop.cash>");
  });

  it(`never renders a fractional, negative or non-finite attempt into the Message-ID (${citation})`, () => {
    for (const attempt of [1.9, -1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(decimal(attempt)).toBe("0");
      expect(mail(attempt)).toContain("Message-ID: <slop-notice-del-1-0@slop.cash>");
    }
  });
});
