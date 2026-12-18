// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { inboxMime } from "../src/notify/mime.ts";

function subjectWords(subject: string): string {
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
  const [headers = ""] = raw.split("\r\n\r\n");
  for (const line of headers.split("\r\n")) expect(line.length).toBeLessThanOrEqual(998);
  const words = [...headers.matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/gu)].map((match) => match[1] ?? "");
  expect(words.length).toBeGreaterThan(0);
  return words.map((word) => Buffer.from(word, "base64").toString("utf8")).join("");
}

describe("inboxMime subject header", () => {
  it("encodes a long ASCII subject instead of one over-long header line", () => {
    const subject = `Payout held for ${"a very long project name ".repeat(20)}today`;
    expect(subjectWords(subject)).toBe(subject);
  });

  it("keeps the edge spaces of an ASCII subject", () => {
    expect(subjectWords("  Payout held  ")).toBe("  Payout held  ");
  });
});
