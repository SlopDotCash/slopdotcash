import { describe, expect, it } from "vitest";
import { keepsShownSession } from "../src/app/sessionView.ts";

describe("a session status recorded in another spelling", () => {
  it("still keeps a signed-in session through a failed refresh", () => {
    expect(keepsShownSession(" SignedIn " as never, "Failed" as never)).toBe(true);
    expect(keepsShownSession("signedOut" as never, " Checking " as never)).toBe(true);
  });
  it("decides ordinary spellings exactly as before", () => {
    expect(keepsShownSession("signedIn", "failed")).toBe(true);
    expect(keepsShownSession("signedOut", "failed")).toBe(false);
    expect(keepsShownSession("checking", "checking")).toBe(false);
    expect(keepsShownSession("signedIn", "signedOut")).toBe(false);
  });
});
