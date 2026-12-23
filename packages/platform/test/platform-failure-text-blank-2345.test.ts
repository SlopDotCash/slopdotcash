// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";
describe("failure whose message is only spaces", () => {
  it("still names its real message or its tag", () => {
    expect(failureText({ reason: "   ", message: "  boom  " })).toBe("boom");
    expect(failureText({ reason: " \t\n ", _tag: "  Rejected  " })).toBe("Rejected");
    expect(failureText({ message: "   " })).toBe("Failure");
    expect(failureText({ _tag: "   ", message: " " })).toBe("Failure");
    expect(failureText({ _tag: "Rejected", event: { type: "submit" }, state: "idle", message: "  " })).toBe("Rejected: event submit in state idle");
  });
  it("reads an ordinary failure as before", () => {
    expect(failureText({ message: "boom" })).toBe("boom");
    expect(failureText({ reason: "first", message: "second" })).toBe("first");
    expect(failureText({ _tag: "Rejected" })).toBe("Rejected");
    expect(failureText(null)).toBe("Failure");
  });
});
