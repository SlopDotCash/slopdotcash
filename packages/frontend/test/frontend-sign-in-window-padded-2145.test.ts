// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it, vi } from "vitest";
import { closeSignInWindow, leaveFor, showAuthorization } from "../src/screens/account/browserWindow.ts";

describe("sign-in window recording spelling", () => {
  it("shows a padded window the same as an ordinary one", () => {
    const replace = vi.fn();
    const close = vi.fn();
    const assign = vi.fn();
    const locationReplace = vi.fn();
    vi.stubGlobal("location", { assign, replace: locationReplace });
    try {
      const popup = { kind: " Popup ", window: { location: { replace }, close } } as never;
      showAuthorization(popup, " https://example.test/auth ");
      expect(replace).toHaveBeenCalledWith("https://example.test/auth");
      closeSignInWindow(popup);
      expect(close).toHaveBeenCalledTimes(1);
      showAuthorization({ kind: " SameTab " } as never, " https://example.test/auth ");
      expect(assign).toHaveBeenCalledWith("https://example.test/auth");
      leaveFor(" /projects ");
      expect(locationReplace).toHaveBeenCalledWith("/projects");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still shows nothing for a blocked window or a blank address", () => {
    const assign = vi.fn();
    const locationReplace = vi.fn();
    vi.stubGlobal("location", { assign, replace: locationReplace });
    try {
      showAuthorization({ kind: " Blocked " } as never, "https://example.test/auth");
      showAuthorization({ kind: "sameTab" }, "  ");
      leaveFor("  ");
      expect(assign).not.toHaveBeenCalled();
      expect(locationReplace).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
