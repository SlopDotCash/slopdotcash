import { afterEach, describe, expect, it, vi } from "vitest";
import { navigateWithin } from "../src/app/useAddress.ts";

describe("navigating within the app", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("leaves the page standing when pushState refuses the address", () => {
    const dispatch = vi.fn();
    vi.stubGlobal("history", { pushState: () => { throw new Error("cross-origin"); } });
    vi.stubGlobal("dispatchEvent", dispatch);
    expect(() => navigateWithin("https://evil.test/inbox")).not.toThrow();
    expect(dispatch).not.toHaveBeenCalled();
  });
  it("still pushes a trimmed ordinary address and announces it", () => {
    const pushState = vi.fn();
    const dispatch = vi.fn();
    vi.stubGlobal("history", { pushState });
    vi.stubGlobal("dispatchEvent", dispatch);
    navigateWithin("  /inbox  ");
    expect(pushState).toHaveBeenCalledWith({}, "", "/inbox");
    expect(dispatch).toHaveBeenCalledTimes(1);
    navigateWithin("   ");
    expect(pushState).toHaveBeenCalledTimes(1);
  });
});
