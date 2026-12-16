// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it, vi } from "vitest";
import { showAuthorization } from "../src/screens/account/browserWindow.ts";

describe("showing the authorization page in the same tab", () => {
  it("does not throw where there is no location to assign", () => {
    vi.stubGlobal("location", undefined);
    try {
      expect(() => showAuthorization({ kind: "sameTab" }, "https://github.com/login/oauth/authorize")).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still assigns the authorization address when a location exists", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    try {
      showAuthorization({ kind: "sameTab" }, "https://github.com/login/oauth/authorize");
      expect(assign).toHaveBeenCalledWith("https://github.com/login/oauth/authorize");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
