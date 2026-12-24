// spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"
import { describe, expect, it } from "vitest";
import { keepsShownSession } from "../src/app/sessionView.ts";

describe("session status recording spelling", () => {
  it("keeps a padded session status the same as an ordinary one", () => {
    expect(keepsShownSession(" SignedIn " as never, " Failed " as never)).toBe(true);
    expect(keepsShownSession("signedIn", " Checking " as never)).toBe(true);
    expect(keepsShownSession(" Checking " as never, "checking")).toBe(false);
    expect(keepsShownSession(" SignedOut " as never, "failed")).toBe(false);
    expect(keepsShownSession("signedIn", " SignedOut " as never)).toBe(false);
  });
});
