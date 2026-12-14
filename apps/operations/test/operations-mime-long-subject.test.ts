// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { encodeHeaderValue } from "../src/notify/mime.ts";

describe("encodeHeaderValue", () => {
  it("folds a long ASCII subject into bounded encoded-word lines", () => {
    const subject = "word ".repeat(300).trim();
    const encoded = encodeHeaderValue(subject);
    expect(Math.max(...encoded.split("\r\n").map((line) => line.length))).toBeLessThanOrEqual(75);
    const words = [...encoded.matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/gu)].map((match) => Buffer.from(match[1] ?? "", "base64").toString("utf8"));
    expect(words.join("")).toBe(subject);
    expect(encodeHeaderValue("Slopbot: Surplus request failed")).toBe("Slopbot: Surplus request failed");
  });
});
