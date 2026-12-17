import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { messageOf } from "../src/app/hooks.ts";
describe("whitespace error message",()=>{
  it("a whitespace error message reads as the fallback",()=>{
    expect(messageOf(Cause.fail(new Error("   ")))).toBe("The request failed. Try again.");
    expect(messageOf(Cause.fail(new Error("boom")))).toBe("boom");
  });
});
