// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { encodeHeaderValue, inboxMime } from "../src/notify/mime.ts";

describe("encodeHeaderValue long ASCII subjects", () => {
  it("keeps a short plain ASCII subject untouched", () => {
    expect(encodeHeaderValue("Slopbot: Surplus request failed")).toBe("Slopbot: Surplus request failed");
  });

  it("folds a long plain ASCII subject into encoded-words instead of one overlong line", () => {
    const subject = "A".repeat(1200);
    const encoded = encodeHeaderValue(subject);
    const lines = encoded.split("\r\n");

    expect(lines.length).toBeGreaterThan(1);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(73);
    const words = [...encoded.matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/gu)].map((match) => match[1] ?? "");
    expect(words.map((word) => Buffer.from(word, "base64").toString("utf8")).join("")).toBe(subject);

    const raw = inboxMime({
      from: "notify@slop.cash",
      to: "admin@slop.cash",
      subject,
      date: "Sat, 05 Dec 2026 00:00:00 +0000",
      deliveryId: "del-long",
      attempt: 1,
      text: "Hello",
      unsubscribeUrl: "",
    });
    const [headers] = raw.split("\r\n\r\n");
    expect(Math.max(...(headers ?? "").split("\r\n").map((line) => line.length))).toBeLessThanOrEqual(81);
  });
});
