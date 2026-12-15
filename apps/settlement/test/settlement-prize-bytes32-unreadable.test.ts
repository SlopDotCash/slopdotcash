// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"; spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"
import { describe, expect, it } from "vitest";
import { bytes32Bytes } from "../src/chain/solana/prize/tree.ts";
describe("prize bytes32 unreadable", () => {
  it("a value naming no bytes32 reads as zero bytes, not a throw or a short array", () => {
    expect(bytes32Bytes("0xzz" as never)).toEqual(new Uint8Array(32));
    expect(bytes32Bytes("0x1234" as never)).toEqual(new Uint8Array(32));
  });
  it("a bytes32 still reads as its bytes", () => {
    const value = `0x${"ab".repeat(32)}` as never;
    expect(bytes32Bytes(value)).toEqual(new Uint8Array(32).fill(0xab));
  });
});
