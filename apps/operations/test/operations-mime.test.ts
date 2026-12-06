// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { inboxMime, quotedPrintable } from "../src/notify/mime.ts";

describe("inboxMime", () => {
  it("never leaves a space or tab at the end of a soft-wrapped quoted-printable line", () => {
    expect(quotedPrintable(`${"a".repeat(74)} b`)).toBe(`${"a".repeat(74)}=\r\n=20b`);
    expect(quotedPrintable(`${"a".repeat(74)}\tb`)).toBe(`${"a".repeat(74)}=\r\n=09b`);
    expect(quotedPrintable(`${"a".repeat(72)} =`)).toBe(`${"a".repeat(72)}=20=\r\n=3D`);
  });

  it("strips control characters from headers and RFC 2047-encodes non-ASCII subjects", () => {
    const raw = inboxMime({
      from: "notify@slop.cash\r\nX-Injected: bad",
      to: "user@example.com\nCc: evil@example.com",
      subject: "Payout — December\r\nBcc: attacker@example.com",
      date: "Sat, 05 Dec 2026 00:00:00 +0000\r\nX-Date-Inj: 1",
      deliveryId: "del-1\r\nX-Id: bad",
      attempt: 1,
      text: "Hello",
      unsubscribeUrl: "https://slop.cash/unsub\r\nX-Unsub: bad",
    });

    const [headers] = raw.split("\r\n\r\n");
    expect(headers).toBeDefined();
    expect(headers).not.toContain("\r\nBcc:");
    expect(headers).not.toContain("\r\nCc:");
    expect(headers).not.toContain("\r\nX-Injected:");
    expect(headers).not.toContain("\r\nX-Date-Inj:");
    expect(headers).not.toContain("\r\nX-Id:");
    expect(headers).not.toContain("\r\nX-Unsub:");
    expect(headers).toContain("Subject: =?UTF-8?B?");
    for (let i = 0; i < headers.length; i++) {
      const code = headers.charCodeAt(i);
      expect(code === 10 || code === 13 || (code >= 32 && code <= 126)).toBe(true);
    }
  });
});
