import { describe, expect, it } from "vitest";
import { modelAsset } from "../src/program/manifest.ts";

describe("security model asset currency spelling reading", () => {
  it("reads a padded currency as that currency", () => {
    expect(modelAsset({ currency: "USDC" })).toBe("USDC");
    expect(modelAsset({ currency: " USDC " })).toBe("USDC");
    expect(modelAsset({ asset: { symbol: "USDC" }, currency: "ignored" })).toBe('{"symbol":"USDC"}');
    expect(modelAsset({})).toBe("");
    expect(modelAsset(undefined)).toBe("");
  });
});
