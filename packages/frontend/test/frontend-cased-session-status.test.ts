import { describe, expect, it } from "vitest";
import { keepsShownSession } from "../src/app/sessionView.ts";
describe("cased session status", () => {
  it("a cased signed-in session still survives a failed refresh", () => {
    expect(keepsShownSession(" SignedIn " as never, "FAILED" as never)).toBe(true);
    expect(keepsShownSession("signedIn", "checking")).toBe(true);
    expect(keepsShownSession("checking", "checking")).toBe(false);
    expect(keepsShownSession("signedOut", "failed")).toBe(false);
  });
});
