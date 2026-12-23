// spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change"
import { describe, expect, it } from "vitest";
import { failureOf } from "../src/wallets/core/injected.ts";
describe("wallet failure with a non-finite code or padded message", () => {
  it("reads as a codeless, readable failure", () => {
    expect(failureOf({ code: Number.NaN, message: "  User rejected  " })).toEqual({ code: undefined, message: "User rejected" });
    expect(failureOf({ code: Number.POSITIVE_INFINITY, message: "   " })).toEqual({ code: undefined, message: "" });
    expect(failureOf({ code: Number.NEGATIVE_INFINITY, message: "declined" })).toEqual({ code: undefined, message: "declined" });
    expect(failureOf("  User rejected the request ")).toEqual({ code: undefined, message: "User rejected the request" });
  });
  it("still reads an ordinary failure exactly as before", () => {
    expect(failureOf({ code: 4001, message: "User rejected" })).toEqual({ code: 4001, message: "User rejected" });
    expect(failureOf(new Error("declined"))).toEqual({ code: undefined, message: "declined" });
    expect(failureOf({ code: 4900 })).toEqual({ code: 4900, message: "" });
    expect(failureOf({ code: 4001, message: "y".repeat(400) }).message).toBe("y".repeat(300));
  });
});
