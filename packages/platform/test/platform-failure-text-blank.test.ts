import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";
describe("failure text", () => {
  it("a blank message names the tag instead", () => {
    expect(failureText({ _tag: "Boom", message: "   " })).toBe("Boom");
    expect(failureText({ _tag: "  ", message: "\n\t" })).toBe("Failure");
  });
  it("a throwing field names the tag instead", () => {
    const hostile = { _tag: "Boom", get message(): string { throw new Error("no"); } };
    expect(failureText(hostile)).toBe("Boom");
  });
  it("a real message still reads", () => {
    expect(failureText({ _tag: "Boom", message: " broke " })).toBe("broke");
  });
});
