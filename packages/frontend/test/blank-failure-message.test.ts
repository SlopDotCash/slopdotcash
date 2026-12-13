// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { messageOf } from "../src/app/hooks.ts";

describe("a failure message with nothing to read", () => {
  it("falls back instead of showing a blank message", () => {
    expect(messageOf(Cause.fail(new Error("")))).toBe("The request failed. Try again.");
    expect(messageOf(Cause.fail(new Error("   ")))).toBe("The request failed. Try again.");
    expect(messageOf(Cause.fail({ message: "\n\t" }))).toBe("The request failed. Try again.");
  });

  it("keeps a message that says something, padding and all", () => {
    expect(messageOf(Cause.fail(new Error("boom")))).toBe("boom");
    expect(messageOf(Cause.fail(new Error(" boom ")))).toBe(" boom ");
  });
});
