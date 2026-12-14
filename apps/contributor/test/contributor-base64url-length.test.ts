// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { base64url } from "../src/client/receipts/formats.schema.ts";

const isBase64url = Schema.is(base64url(40));

describe("receipt base64url fields", () => {
  it("refuses lengths no unpadded base64url value has", () => {
    expect(isBase64url("a".repeat(40))).toBe(true);
    expect(isBase64url("a".repeat(41))).toBe(false);
    expect(isBase64url("a".repeat(42))).toBe(true);
    expect(isBase64url("a".repeat(43))).toBe(true);
    expect(isBase64url("a".repeat(45))).toBe(false);
  });
});
