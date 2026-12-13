// spec/operations/notifications.md, "Only independent provider evidence for the exact attempt and destination settles a send"
import { describe, expect, it } from "vitest";
import { mailCapture } from "../src/testing/mail.ts";

describe("mail capture message identity", () => {
  it('refuses a Message-ID that names no message (spec/operations/notifications.md, "Only independent provider evidence for the exact attempt and destination settles a send")', () => {
    const capture = mailCapture();
    const send = (messageId: string) =>
      capture.binding({
        from: "notifications@slop.cash",
        to: "reader@example.test",
        raw: `From: notifications@slop.cash\r\nTo: reader@example.test\r\nMessage-ID:${messageId}\r\n\r\nbody`,
      });
    expect(send("")).toBe("invalid message-id");
    expect(send(" ")).toBe("invalid message-id");
    expect(send(" not-an-id")).toBe("invalid message-id");
    expect(send(" <>")).toBe("invalid message-id");
    expect(send(" <two words@slop.cash>")).toBe("invalid message-id");
    expect(send(" <@slop.cash>")).toBe("invalid message-id");
    expect(send(" <notice@>")).toBe("invalid message-id");
    expect(send(" <a@b@c>")).toBe("invalid message-id");
    expect(capture.messages()).toEqual([]);
    expect(send(" <slop-notice-1-1@slop.cash>")).toBeUndefined();
    expect(capture.messages()).toHaveLength(1);
  });
});
