// spec/contracts/solanaEscrow.md, "A Token-2022 mint has at most metadata extensions and no active authority, and its token accounts at most ImmutableOwner"
import { describe, expect, it } from "vitest";
import { type Account, type Address, TOKEN_2022_PROGRAM, TOKEN_PROGRAM, addressOf } from "@repo/platform/chain/solanaWire";
import { decodeVault } from "../src/chain/solana/accounts.ts";
import { u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "A Token-2022 mint has at most metadata extensions and no active authority, and its token accounts at most ImmutableOwner"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const project = addressOf(filled(3)) as Address;
const mint = addressOf(filled(4)) as Address;

function vault(fields: { readonly token2022?: boolean; readonly state?: number; readonly delegate?: boolean; readonly delegatedAmount?: bigint; readonly closeAuthority?: boolean; readonly extensions?: ReadonlyArray<readonly [number, number]>; readonly extraBytes?: number }) {
  const extensions = fields.extensions ?? [];
  const size = 165 + (extensions.length > 0 ? 1 + extensions.reduce((sum, [, length]) => sum + 4 + length, 0) : 0) + (fields.extraBytes ?? 0);
  const data = new Uint8Array(size);
  data.set(filled(4), 0);
  data.set(filled(3), 32);
  data.set(u64le(1000n as U64), 64);
  if (fields.delegate === true) {
    new DataView(data.buffer).setUint32(72, 1, true);
    data.set(filled(8), 76);
  }
  data[108] = fields.state ?? 1;
  data.set(u64le((fields.delegatedAmount ?? 0n) as U64), 121);
  if (fields.closeAuthority === true) {
    new DataView(data.buffer).setUint32(129, 1, true);
    data.set(filled(8), 133);
  }
  if (extensions.length > 0) {
    data[165] = 2;
    let at = 166;
    for (const [type, length] of extensions) {
      new DataView(data.buffer).setUint16(at, type, true);
      new DataView(data.buffer).setUint16(at + 2, length, true);
      at += 4 + length;
    }
  }
  const account: Account = { owner: fields.token2022 === true ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM, lamports: 1n, executable: false, data };
  return decodeVault(account, { program, project, mint });
}

describe("solana token vault shape", () => {
  it(`decodes the vaults the escrow can hold (${citation})`, () => {
    expect(vault({}).kind).toBe("decoded");
    expect(vault({ state: 2 }).kind).toBe("decoded");
    expect(vault({ token2022: true }).kind).toBe("decoded");
    expect(vault({ token2022: true, extensions: [[7, 0]] }).kind).toBe("decoded");
  });

  it(`refuses vaults carrying a delegate or close authority the program never grants (${citation})`, () => {
    expect(vault({ delegate: true })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ delegatedAmount: 5n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ closeAuthority: true })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ token2022: true, delegate: true })).toEqual({ kind: "malformed", issue: "invalidState" });
  });

  it(`refuses vault states outside the admitted token account shape (${citation})`, () => {
    expect(vault({ state: 0 })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ state: 3 })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ token2022: true, state: 2 })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ extensions: [[7, 0]] })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ token2022: true, extensions: [[9, 0]] })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ token2022: true, extensions: [[7, 0], [7, 0]] })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(vault({ token2022: true, extensions: [[7, 1]] })).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
