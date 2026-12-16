import { describe, expect, it } from "vitest";
import { mailCapture } from "../src/testing/mail.ts";
const mail = { from: "a@example.com", to: "b@example.com", raw: "Message-ID: <1>\r\nFrom: a@example.com\r\n\r\nbody" };
describe("mail capture refusals", () => {
  it("a fractional refusal count refuses only whole messages", () => {
    const capture = mailCapture();
    capture.reject(1.5);
    expect(capture.binding(mail)).toContain("refused");
    expect(capture.binding(mail)).toBeUndefined();
    capture.reject(Number.NaN);
    expect(capture.binding(mail)).toBeUndefined();
    expect(capture.messages()).toHaveLength(2);
  });
  it("whole refusal counts still work", () => {
    const capture = mailCapture();
    capture.reject(2);
    expect(capture.binding(mail)).toContain("refused");
    expect(capture.binding(mail)).toContain("refused");
    expect(capture.binding(mail)).toBeUndefined();
  });
});
