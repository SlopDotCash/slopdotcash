// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { base64url } from "../src/client/receipts/formats.schema.ts";

const isDeviceKey = Schema.is(base64url(40));

describe("base64url length", () => {
  it("a length no encoding produces is refused", () => {
    expect(isDeviceKey("A".repeat(41))).toBe(false);
    expect(isDeviceKey("A".repeat(45))).toBe(false);
  });
  it("real unpadded lengths still pass", () => {
    expect(isDeviceKey("A".repeat(43))).toBe(true);
    expect(isDeviceKey("A".repeat(54))).toBe(true);
    expect(isDeviceKey("A".repeat(39))).toBe(false);
  });
});
