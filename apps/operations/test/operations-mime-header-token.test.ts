// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { adminMime, inboxMime } from "../src/notify/mime.ts";

describe("mime identifier headers", () => {
  it("a delivery id cannot close its Message-ID or name another one", () => {
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "user@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del 1> <evil@example.com",
      attempt: 1,
      text: "Hello",
      unsubscribeUrl: "https://slop.cash/unsub?x=1> <https://evil.example/",
    });
    const [headers] = raw.split("\r\n\r\n");
    expect(headers).toContain("Message-ID: <slop-notice-del1evilexample.com-1@slop.cash>");
    expect(headers).toContain("List-Unsubscribe: <https://slop.cash/unsub?x=1https://evil.example/>");
    expect(headers).not.toContain("<evil@example.com");
    for (let i = 0; i < (headers ?? "").length; i++) {
      const code = (headers ?? "").charCodeAt(i);
      expect(code === 10 || code === 13 || (code >= 32 && code <= 126)).toBe(true);
    }
  });

  it("a non-ASCII delivery or message id reads as its ASCII token", () => {
    const raw = adminMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      messageId: "dél 1> <evil@example.com",
      text: "Hello",
    });
    expect(raw).toContain("Message-ID: <dl1evilexample.com@slop.cash>");
  });

  it("keeps an ordinary delivery id and unsubscribe url as written", () => {
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "user@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-1_2.3~x",
      attempt: 2,
      text: "Hello",
      unsubscribeUrl: "https://slop.cash/api/v1/notifications/email/unsubscribe?token=abc-123_~",
    });
    expect(raw).toContain("Message-ID: <slop-notice-del-1_2.3~x-2@slop.cash>");
    expect(raw).toContain("List-Unsubscribe: <https://slop.cash/api/v1/notifications/email/unsubscribe?token=abc-123_~>");
  });
});
