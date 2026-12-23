// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText, refusalDuring, stepRefusal } from "../src/refusal.ts";
describe("refusal recorded padded or with a blank reason", () => {
  it("still names its event, state and tag", () => {
    const refused = { _tag: " Rejected ", event: { type: " computeLive " }, state: { phase: " Answering " } };
    expect(stepRefusal(refused)).toBe("event computeLive in state Answering");
    expect(refusalDuring(refused, "retained attribution")).toBe("Rejected during retained attribution (event computeLive in state Answering)");
    expect(failureText({ _tag: " EvidenceRefused ", reason: "   " })).toBe("EvidenceRefused");
    expect(failureText({ _tag: "EvidenceRefused", reason: "  ", message: "Value census repeats a source" })).toBe("Value census repeats a source");
  });
  it("still reads an ordinary refusal and refuses an unsafe or absent name", () => {
    expect(stepRefusal({ event: { type: "close" }, state: "Open" })).toBe("event close in state Open");
    expect(stepRefusal({ event: { type: "token secret" }, state: { phase: "Open" } })).toBeUndefined();
    expect(failureText({ _tag: "NotCollected" })).toBe("NotCollected");
    expect(failureText({ _tag: "  ", reason: " " })).toBe("Failure");
  });
});
