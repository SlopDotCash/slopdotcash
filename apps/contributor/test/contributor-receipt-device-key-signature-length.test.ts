import { Schema } from "effect";
import { expect, it } from "vitest";
import { DevicePublicKey, DeviceSignature } from "../src/client/receipts/receipt.schema.ts";

it('reads an Ed25519 device key and signature at their exact encoded lengths (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(DevicePublicKey)(`MCowBQYDK2VwAyEA${"A".repeat(43)}`)).toBe(true);
  expect(Schema.is(DevicePublicKey)(`MCowBQYDK2VwAyEA${"A".repeat(42)}U`)).toBe(true);
  expect(Schema.is(DeviceSignature)(`${"B".repeat(82)}BBBA`)).toBe(true);
});

it('refuses a device key or signature that cannot be an Ed25519 value (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  for (const key of ["A".repeat(40), "A".repeat(54), "A".repeat(58), "A".repeat(59), "A".repeat(60), "A".repeat(4096), `MCowBQYDK2VwAyEA${"A".repeat(42)}B`]) {
    expect(Schema.is(DevicePublicKey)(key)).toBe(false);
  }
  for (const signature of ["B".repeat(64), "B".repeat(85), "B".repeat(86), `${"B".repeat(85)}E`, "B".repeat(87), "B".repeat(4096)]) {
    expect(Schema.is(DeviceSignature)(signature)).toBe(false);
  }
});
