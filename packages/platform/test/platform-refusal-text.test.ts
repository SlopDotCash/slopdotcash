// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText, refusalDuring } from "../src/refusal.ts";

const refusal = { _tag: "Rejected", event: { type: "Publish" }, state: "Draft" };

describe("refusal text", () => {
  it("keeps the stage and message to one bounded line", () => {
    expect(refusalDuring(refusal, "publication\nforged line")).toBe("Rejected during unknown (event Publish in state Draft)");
    expect(refusalDuring(refusal, "publication")).toBe("Rejected during publication (event Publish in state Draft)");
    expect(failureText({ message: "first\nsecond" })).toBe("first second");
    expect(failureText({ _tag: "Bad\nTag" })).toBe("Failure");
  });
});
