import { expect, test } from "bun:test";
import { evmKey } from "./shared";

test("a 32-byte value outside the secp256k1 scalar range is refused as a key", () => {
  const name = "ESCROW_ACCEPTANCE_TEST_KEY";
  process.env[name] = `0x${"0".repeat(64)}`;
  expect(() => evmKey(name)).toThrow("not a valid secp256k1 private key");
  process.env[name] =
    "0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141";
  expect(() => evmKey(name)).toThrow("not a valid secp256k1 private key");
  process.env[name] = `0x${"0".repeat(63)}1`;
  expect(evmKey(name)).toBe(process.env[name] as `0x${string}`);
  delete process.env[name];
});
