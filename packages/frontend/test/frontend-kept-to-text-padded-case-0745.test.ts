// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { keptToText, type WayKind } from "../src/wallets/fee/feeCalls.ts";

describe("kept-to text kind recording spelling", () => {
  it("reads a padded or capitalised slop kind as the burn address", () => {
    expect(keptToText(" SLOP " as unknown as WayKind)).toBe("the burn address");
    expect(keptToText("Slop" as unknown as WayKind)).toBe("the burn address");
    expect(keptToText("slop")).toBe("the burn address");
  });

  it("still reads a stable kind as the fee wallet", () => {
    expect(keptToText(" stable " as unknown as WayKind)).toBe("Slop's fee wallet");
    expect(keptToText("stable")).toBe("Slop's fee wallet");
  });
});
