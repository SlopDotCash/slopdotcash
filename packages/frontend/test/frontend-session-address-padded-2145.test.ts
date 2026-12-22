// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it, vi } from "vitest";
import { currentAddress, leaveFor, replaceAddress } from "../src/session/address.ts";

describe("session address recording spelling", () => {
  it("reaches a padded path the same as an ordinary one", () => {
    const replaceState = vi.fn();
    const assign = vi.fn();
    vi.stubGlobal("history", { state: { kept: true }, replaceState });
    vi.stubGlobal("location", { pathname: " /projects ", search: " ?a=1 ", hash: " #top ", assign });
    try {
      expect(currentAddress()).toEqual({ pathname: "/projects", search: "?a=1", hash: "#top" });
      replaceAddress(" /projects ", true);
      expect(replaceState).toHaveBeenCalledWith({ kept: true }, "", "/projects");
      leaveFor(" /projects ");
      expect(assign).toHaveBeenCalledWith("/projects");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still sends a blank path to the root", () => {
    const replaceState = vi.fn();
    const assign = vi.fn();
    vi.stubGlobal("history", { state: null, replaceState });
    vi.stubGlobal("location", { pathname: "  ", search: "", hash: "", assign });
    try {
      expect(currentAddress().pathname).toBe("/");
      replaceAddress("  ", false);
      expect(replaceState).toHaveBeenCalledWith(null, "", "/");
      leaveFor("");
      expect(assign).toHaveBeenCalledWith("/");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
