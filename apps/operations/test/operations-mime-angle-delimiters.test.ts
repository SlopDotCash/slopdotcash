// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { adminMime, inboxMime } from "../src/notify/mime.ts";

describe("mime angle delimiters", () => {
  it("a delivery id or unsubscribe url cannot close its angle brackets and add a second address", () => {
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "user@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del> <evil@x.example",
      attempt: 1,
      text: "Hi",
      unsubscribeUrl: "https://slop.cash/unsub> <https://evil.example/unsub",
    });
    expect(raw).toContain("Message-ID: <slop-notice-delevil@x.example-1@slop.cash>\r\n");
    expect(raw).not.toContain("<evil@x.example-1@slop.cash>");
    expect(raw).toContain("List-Unsubscribe: <https://slop.cash/unsubhttps://evil.example/unsub>\r\n");
    expect(raw).not.toContain("<https://evil.example/unsub>");
  });

  it("an admin message id cannot add a second address, and plain ids are unchanged", () => {
    const raw = adminMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      messageId: "msg> <evil@x.example",
      text: "Hi",
    });
    expect(raw).toContain("Message-ID: <msgevil@x.example@slop.cash>\r\n");
    expect(raw).not.toContain("<evil@x.example@slop.cash>");

    const plain = inboxMime({
      from: "notify@slop.cash",
      to: "user@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-1",
      attempt: 2,
      text: "Hi",
      unsubscribeUrl: "https://slop.cash/unsub?token=abc",
    });
    expect(plain).toContain("Message-ID: <slop-notice-del-1-2@slop.cash>\r\n");
    expect(plain).toContain("List-Unsubscribe: <https://slop.cash/unsub?token=abc>\r\n");
  });
});
