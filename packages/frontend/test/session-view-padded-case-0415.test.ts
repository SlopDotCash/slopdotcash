// spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"
import { describe, expect, it } from "vitest";
import { keepsShownSession } from "../src/app/sessionView.ts";

describe("session status recording spelling", () => {
  it("reads a padded status the same as an ordinary one", () => {
    expect(keepsShownSession(" SignedIn " as never, " Failed " as never)).toBe(true);
    expect(keepsShownSession("signedIn", "failed")).toBe(true);
    expect(keepsShownSession(" SignedIn " as never, " Checking " as never)).toBe(true);
    expect(keepsShownSession(" Checking " as never, "checking")).toBe(false);
  });

  it("still replaces the shown session on sign-out", () => {
    expect(keepsShownSession(" SignedIn " as never, " SignedOut " as never)).toBe(false);
    expect(keepsShownSession("signedOut", "failed")).toBe(false);
  });
});
