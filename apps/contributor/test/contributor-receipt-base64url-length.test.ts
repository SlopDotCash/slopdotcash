// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { base64url } from "../src/client/receipts/formats.schema.ts";

const accepts = (value: string): boolean => Schema.is(base64url(40))(value);

describe("base64url receipt format", () => {
  it("refuses a length no unpadded base64url value can have", () => {
    expect(accepts("A".repeat(41))).toBe(false);
    expect(accepts("A".repeat(85))).toBe(false);
  });

  it("still accepts the device key and signature lengths", () => {
    expect(accepts("A".repeat(43))).toBe(true);
    expect(accepts("A".repeat(86))).toBe(true);
    expect(accepts("A".repeat(40))).toBe(true);
  });
});
