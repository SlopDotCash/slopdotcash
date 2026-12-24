import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveFor, replaceAddress } from "../src/session/address.ts";

describe("leaving or replacing the address", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("goes nowhere on a blank path instead of reloading", () => {
    const assign = vi.fn();
    const replaceState = vi.fn();
    vi.stubGlobal("location", { assign });
    vi.stubGlobal("history", { state: { kept: true }, replaceState });
    leaveFor("   ");
    replaceAddress("  ", true);
    expect(assign).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });
  it("still leaves and replaces with the trimmed path, never throwing", () => {
    const assign = vi.fn();
    const replaceState = vi.fn();
    vi.stubGlobal("location", { assign });
    vi.stubGlobal("history", { state: { kept: true }, replaceState });
    leaveFor(" /inbox ");
    expect(assign).toHaveBeenCalledWith("/inbox");
    replaceAddress(" /account ", true);
    expect(replaceState).toHaveBeenCalledWith({ kept: true }, "", "/account");
    vi.stubGlobal("location", { assign: () => { throw new Error("blocked"); } });
    expect(() => leaveFor("/inbox")).not.toThrow();
  });
});
