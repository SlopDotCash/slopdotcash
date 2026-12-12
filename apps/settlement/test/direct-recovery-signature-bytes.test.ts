// spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement"
import { describe, expect, it } from "vitest";
import { signaturesWellFormed } from "../src/direct/recovery.vibe";

const citation = 'spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement"';

describe("Direct Solana payment recovery signature byte-length validation", () => {
  it(`rejects non-64-byte base58 recovery signatures (${citation})`, () => {
    for (const badSignature of ["1", "a", "2".repeat(64), "2".repeat(80), "z".repeat(88), "1".repeat(65)]) {
      expect(signaturesWellFormed([{ messageId: "msg-1", signature: badSignature }])).toBe(false);
    }
  });

  it(`rejects duplicate messageIds even when signatures decode to 64 bytes (${citation})`, () => {
    expect(
      signaturesWellFormed([
        { messageId: "msg-1", signature: "5".repeat(88) },
        { messageId: "msg-1", signature: "6".repeat(88) },
      ]),
    ).toBe(false);
  });

  it(`accepts exact 64-byte Solana recovery signatures with unique messageIds (${citation})`, () => {
    expect(
      signaturesWellFormed([
        { messageId: "msg-1", signature: "5".repeat(88) },
        { messageId: "msg-2", signature: "1".repeat(64) },
      ]),
    ).toBe(true);
  });
});
