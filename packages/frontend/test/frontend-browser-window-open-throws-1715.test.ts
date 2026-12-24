import { afterEach, describe, expect, it, vi } from "vitest";
import { closeSignInWindow, leaveFor, openSignInWindow, showAuthorization } from "../src/screens/account/browserWindow.ts";

describe("a sign-in window the browser refuses", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reports blocked, or the same tab locally, when opening throws", () => {
    vi.stubGlobal("window", { open: () => { throw new Error("blocked"); } });
    expect(openSignInWindow(false)).toEqual({ kind: "blocked" });
    expect(openSignInWindow(true)).toEqual({ kind: "sameTab" });
  });
  it("still opens an ordinary popup and clears its opener", () => {
    const popup = { opener: {} as unknown };
    vi.stubGlobal("window", { open: () => popup });
    const target = openSignInWindow(false);
    expect(target.kind).toBe("popup");
    expect(popup.opener).toBeNull();
  });
  it("never throws showing, closing or leaving, and trims the address", () => {
    const replace = vi.fn(() => { throw new Error("gone"); });
    const target = { kind: "popup", window: { location: { replace }, close: () => { throw new Error("gone"); } } } as never;
    expect(() => showAuthorization(target, " https://example.test/auth ")).not.toThrow();
    expect(replace).toHaveBeenCalledWith("https://example.test/auth");
    expect(() => closeSignInWindow(target)).not.toThrow();
    const assign = vi.fn();
    vi.stubGlobal("location", { assign, replace: assign });
    leaveFor("   ");
    expect(assign).not.toHaveBeenCalled();
    leaveFor(" /inbox ");
    expect(assign).toHaveBeenCalledWith("/inbox");
  });
});
