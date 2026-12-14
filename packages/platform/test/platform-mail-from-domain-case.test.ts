import { describe, expect, it } from "vitest";
import { mailCapture } from "../src/testing/mail.ts";

const raw = (from: string) => [
  `From: Slop <${from}>`,
  "To: member@slop.test",
  "Subject: Fixture notice",
  "Message-ID: <notice@slop.test>",
  "",
  "hello",
].join("\r\n");

describe("mailCapture From matching", () => {
  it("matches the domain case-insensitively and keeps the local part exact", () => {
    const capture = mailCapture();
    expect(capture.binding({ from: "notifications@slop.cash", to: "member@slop.test", raw: raw("notifications@SLOP.CASH") })).toBeUndefined();
    expect(capture.messages()).toHaveLength(1);
    expect(capture.binding({ from: "notifications@slop.cash", to: "member@slop.test", raw: raw("Notifications@slop.cash") }))
      .toBe("From: header does not match mail from");
    expect(capture.binding({ from: "notifications@slop.cash", to: "member@slop.test", raw: raw("notifications@evil.test") }))
      .toBe("From: header does not match mail from");
    expect(capture.messages()).toHaveLength(1);
  });
});
