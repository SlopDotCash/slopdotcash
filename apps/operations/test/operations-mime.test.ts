// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { forward } from "../src/local/dev/workers.ts";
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
});

describe('local worker forwarding (spec/backend/local.md, "A handoff binds one actor, exact loopback origin and environment")', () => {
  it("forwards a bodiless 205 answer without handing the Response constructor a body", async () => {
    const mf = { dispatchFetch: () => Promise.resolve(new Response(null, { status: 205 })) } as never;
    const answer = await forward(mf, new Request("http://127.0.0.1/"));
    expect(answer.status).toBe(205);
    const ok = { dispatchFetch: () => Promise.resolve(new Response("hi", { status: 200 })) } as never;
    expect(await (await forward(ok, new Request("http://127.0.0.1/"))).text()).toBe("hi");
  });
});
