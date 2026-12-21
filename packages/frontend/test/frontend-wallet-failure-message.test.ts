// spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change"
import { describe, expect, it } from "vitest";
import { failureOf } from "../src/wallets/core/injected.ts";

describe("wallet failure messages keep whole characters at the cap", () => {
  it("drops a character the 300-unit cap would split instead of leaving a lone surrogate", () => {
    const failure = failureOf({ code: 4001, message: `${"x".repeat(299)}\u{1F600}tail` });
    expect(failure).toEqual({ code: 4001, message: "x".repeat(299) });
    expect(failure.message.isWellFormed()).toBe(true);
  });

  it("keeps a character that fits whole inside the cap", () => {
    expect(failureOf({ code: 4001, message: `${"x".repeat(298)}\u{1F600}tail` }).message).toBe(`${"x".repeat(298)}\u{1F600}`);
  });

  it("still caps a plain long message at 300 units and passes short ones through", () => {
    expect(failureOf({ code: 4001, message: "y".repeat(400) }).message).toBe("y".repeat(300));
    expect(failureOf(new Error("declined"))).toEqual({ code: undefined, message: "declined" });
    expect(failureOf({ code: 4900 })).toEqual({ code: 4900, message: "" });
  });

  it("keeps the message of a failure thrown as a plain string, capped like any other", () => {
    expect(failureOf("User rejected the request")).toEqual({ code: undefined, message: "User rejected the request" });
    expect(failureOf("z".repeat(400)).message).toBe("z".repeat(300));
    expect(failureOf("")).toEqual({ code: undefined, message: "" });
  });
});
