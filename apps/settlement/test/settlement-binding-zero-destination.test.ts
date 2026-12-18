import { describe, expect, it } from "vitest";
import { decodeBinding } from "../src/chain/evm/abi.ts";
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const binding = (destination: bigint, version: bigint, cancelled: bigint) => `0x${word(destination)}${word(version)}${word(0n)}${word(0n)}${word(cancelled)}`;
describe("binding zero destination", () => {
  it("a live binding to the zero destination does not read", () => {
    expect(decodeBinding(binding(0n, 1n, 0n))).toBeUndefined();
    expect(decodeBinding(binding(0n, 0n, 0n))?.version).toBe(0n);
    expect(decodeBinding(binding(1n, 1n, 0n))?.version).toBe(1n);
    expect(decodeBinding(binding(0n, 1n, 1n))?.cancelled).toBe(true);
  });
});
