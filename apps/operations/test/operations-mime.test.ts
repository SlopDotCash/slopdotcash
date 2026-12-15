// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { adminMime, inboxMime, quotedPrintable } from "../src/notify/mime.ts";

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

  it("encodes an ASCII subject that itself looks like an RFC 2047 encoded-word", () => {
    const subject = "New Slop project application: =?UTF-8?B?U2xvcCBhcHByb3ZlZA==?=";
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject,
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-2",
      attempt: 1,
      text: "Hello",
      unsubscribeUrl: "",
    });

    const [headers] = raw.split("\r\n\r\n");
    expect(headers).toBeDefined();
    expect(headers).not.toContain("=?UTF-8?B?U2xvcCBhcHByb3ZlZA==?=");
    const words = [...(headers ?? "").matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/gu)].map((match) => match[1] ?? "");
    expect(words.length).toBeGreaterThan(0);
    expect(words.map((word) => Buffer.from(word, "base64").toString("utf8")).join("")).toBe(subject);
  });

  it("leaves a plain ASCII subject untouched", () => {
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject: "Slopbot: Surplus request failed",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-3",
      attempt: 1,
      text: "Hello",
      unsubscribeUrl: "",
    });
    expect(raw).toContain("Subject: Slopbot: Surplus request failed\r\n");
  });

  it("strips invisible and bidi characters from headers", () => {
    const raw = inboxMime({
      from: "Slop \u202etxt.exe\u202c <notify@slop.cash>",
      to: "user\u200b@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del\u200b-1",
      attempt: 1,
      text: "Hi",
      unsubscribeUrl: "https://slop.cash/unsub\u202e",
    });
    const [headers] = raw.split("\r\n\r\n");
    expect(headers).toContain("From: Slop txt.exe <notify@slop.cash>");
    expect(headers).toContain("To: user@example.com");
    expect(headers).toContain("Message-ID: <slop-notice-del-1-1@slop.cash>");
    expect(headers).toContain("List-Unsubscribe: <https://slop.cash/unsub>");
    for (let i = 0; i < (headers ?? "").length; i++) {
      const code = (headers ?? "").charCodeAt(i);
      expect(code === 10 || code === 13 || (code >= 32 && code <= 126)).toBe(true);
    }
  });
  it("percent-encodes a non-ASCII delivery id, unsubscribe address and message id instead of leaving them raw in headers", () => {
    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "user@example.com",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-\u00e9 1>",
      attempt: 1,
      text: "Hi",
      unsubscribeUrl: "https://slop.cash/unsub?t=a%2Fb \u00e9",
    });
    expect(raw).toContain("Message-ID: <slop-notice-del-%C3%A9%201%3E-1@slop.cash>");
    expect(raw).toContain("List-Unsubscribe: <https://slop.cash/unsub?t=a%2Fb%20%C3%A9>");
    const admin = adminMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject: "Hello",
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      messageId: "notice \u00e9",
      text: "Hi",
    });
    expect(admin).toContain("Message-ID: <notice%20%C3%A9@slop.cash>");
    for (const mail of [raw, admin]) {
      const [headers] = mail.split("\r\n\r\n");
      for (let i = 0; i < (headers ?? "").length; i++) {
        const code = (headers ?? "").charCodeAt(i);
        expect(code === 10 || code === 13 || (code >= 32 && code <= 126)).toBe(true);
      }
    }
  });
});
