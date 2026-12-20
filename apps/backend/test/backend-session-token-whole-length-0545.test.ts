// spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"
import { describe, expect, it } from "vitest";
import { tokenLengthAllowed } from "../src/sessionToken.ts";

describe("session token length", () => {
  it("accepts a whole length in range", () => {
    expect(tokenLengthAllowed(40)).toBe(true);
    expect(tokenLengthAllowed(128)).toBe(true);
  });
  it("refuses a fractional or out-of-range length", () => {
    expect(tokenLengthAllowed(40.5)).toBe(false);
    expect(tokenLengthAllowed(39)).toBe(false);
    expect(tokenLengthAllowed(129)).toBe(false);
  });
});
