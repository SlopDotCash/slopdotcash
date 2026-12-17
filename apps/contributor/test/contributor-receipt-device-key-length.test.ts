// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { DevicePublicKey, DeviceSignature } from "../src/client/receipts/receipt.schema.ts";

const key = (value: string): boolean => Schema.is(DevicePublicKey)(value);
const signature = (value: string): boolean => Schema.is(DeviceSignature)(value);

describe("receipt device key and signature formats", () => {
  it("accepts exactly one Ed25519 key and signature", () => {
    expect(key("A".repeat(43))).toBe(true);
    expect(key(`${"A".repeat(42)}Q`)).toBe(true);
    expect(key(`${"A".repeat(42)}E`)).toBe(true);
    expect(key(`${"A".repeat(42)}I`)).toBe(true);
    expect(key(`${"A".repeat(42)}M`)).toBe(true);
    expect(key(`${"A".repeat(42)}8`)).toBe(true);
    expect(signature("A".repeat(86))).toBe(true);
    expect(signature(`${"A".repeat(85)}w`)).toBe(true);
  });

  it("refuses a shorter or longer value", () => {
    expect(key("A".repeat(42))).toBe(false);
    expect(key("A".repeat(44))).toBe(false);
    expect(signature("A".repeat(85))).toBe(false);
    expect(signature("A".repeat(87))).toBe(false);
  });

  it("refuses a non-canonical final character", () => {
    expect(key(`${"A".repeat(42)}B`)).toBe(false);
    expect(signature(`${"A".repeat(85)}B`)).toBe(false);
    expect(signature(`${"A".repeat(85)}E`)).toBe(false);
  });
});
