import { describe, expect, it, vi } from "vitest";
const sent: Array<{ from: string; to: string; raw: string }> = [];
vi.mock("cloudflare:email", () => ({
  EmailMessage: class EmailMessage {
    constructor(from: string, to: string, raw: string) {
      sent.push({ from, to, raw });
    }
  },
}));
import { envelope } from "../src/worker/envelope.ts";
describe("envelope address trim", () => {
  it("an envelope address spelled with surrounding space reads trimmed", () => {
    envelope({ from: "  sender@example.com  ", to: "\treceiver@example.com ", raw: "Subject: hi" });
    expect(sent.at(-1)).toEqual({ from: "sender@example.com", to: "receiver@example.com", raw: "Subject: hi" });
  });
});
