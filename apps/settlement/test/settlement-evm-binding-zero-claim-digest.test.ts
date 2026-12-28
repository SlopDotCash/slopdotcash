// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { decodeBinding } from "../src/chain/evm/abi.ts";

const word = (value: string) => value.padStart(64, "0");
const binding = (version: bigint, claimDigest: string) =>
  `0x${word("1111111111111111111111111111111111111111")}${word(version.toString(16))}${word(claimDigest)}${word("64")}${word("0")}`;

describe("evm wallet binding claim digest", () => {
  it('refuses a versioned binding with no claim digest (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(decodeBinding(binding(1n, "0")), undefined);
  });

  it('keeps a versioned binding naming its claim digest (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(decodeBinding(binding(1n, "a".repeat(64)))?.version, 1n);
  });

  it('keeps the empty version-zero binding readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(decodeBinding(binding(0n, "0"))?.version, 0n);
  });
});
