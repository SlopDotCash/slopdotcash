// spec/slopbot/cardPages.md, "Setup shows whether a repository earns, and its admin turns the share on"
import { describe, expect, it } from "vitest";
import { takeOverOffered } from "../src/screens/cards/CardSetupPage.tsx";

describe("take over the share while project money waits", () => {
  it("is offered when only waiting money exists (spec/slopbot/cardPages.md, \"Setup shows whether a repository earns, and its admin turns the share on\")", () => {
    expect(takeOverOffered({ status: "earns", waitingMinor: 100, readyMinor: 0 }, 0)).toBe(true);
  });

  it("is still offered for ready money and for deposit money (spec/slopbot/cardPages.md, \"Setup shows whether a repository earns, and its admin turns the share on\")", () => {
    expect(takeOverOffered({ status: "earns", waitingMinor: 0, readyMinor: 100 }, 0)).toBe(true);
    expect(takeOverOffered({ status: "earns", waitingMinor: 0, readyMinor: 0 }, 100)).toBe(true);
  });

  it("is not offered when no money waits, is ready, or sits in deposits (spec/slopbot/cardPages.md, \"Setup shows whether a repository earns, and its admin turns the share on\")", () => {
    expect(takeOverOffered({ status: "earns", waitingMinor: 0, readyMinor: 0 }, 0)).toBe(false);
  });

  it("is not offered before the share earns or while new terms are unaccepted (spec/slopbot/cardPages.md, \"Setup shows whether a repository earns, and its admin turns the share on\")", () => {
    expect(takeOverOffered({ status: "not-opted-in", waitingMinor: 100, readyMinor: 0 }, 0)).toBe(false);
    expect(takeOverOffered({ status: "earns", oldTerms: true, waitingMinor: 100, readyMinor: 0 }, 0)).toBe(false);
  });
});
