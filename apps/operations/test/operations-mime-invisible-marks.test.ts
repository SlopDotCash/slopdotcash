// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { encodeHeaderValue, stripControls } from "../src/notify/mime.ts";

const citation = 'spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"';

describe("operations mime headers", () => {
  it(`invisible marks are stripped from mail headers like the other hidden characters (${citation})`, () => {
    expect(stripControls("a\u034fb")).toBe("ab");
    expect(stripControls("a\u180b\u180c\u180db")).toBe("ab");
    expect(stripControls("a\u17b4\u17b5b")).toBe("ab");
    expect(encodeHeaderValue("Case \u034fclosed")).toBe("Case closed");
  });

  it(`visible text and already-stripped characters are unchanged (${citation})`, () => {
    expect(stripControls("Case closed")).toBe("Case closed");
    expect(stripControls("a\u200bb\ufe0fc")).toBe("abc");
    expect(encodeHeaderValue("Case closed")).toBe("Case closed");
  });
});
