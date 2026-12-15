// spec/contracts/solanaEscrow.md, "The program upgrade authority writes the Config once with three distinct keys"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { CONFIG_SIZE, accountDiscriminator, decodeConfig } from "../src/chain/solana/accounts.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The program upgrade authority writes the Config once with three distinct keys"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function config(fields: { readonly identity?: number; readonly fee?: number; readonly rotation?: number }) {
  const data = new Uint8Array(CONFIG_SIZE);
  data.set(accountDiscriminator("Config"), 0);
  if (fields.identity !== 0) data.set(filled(fields.identity ?? 1), 8);
  if (fields.fee !== 0) data.set(filled(fields.fee ?? 2), 40);
  if (fields.rotation !== 0) data.set(filled(fields.rotation ?? 3), 72);
  data[104] = 254;
  return decodeConfig(account(data), program);
}

describe("solana config authorities", () => {
  it(`decodes a Config with three distinct nonzero authorities (${citation})`, () => {
    expect(config({}).kind).toBe("decoded");
    expect(config({ identity: 7, fee: 8, rotation: 9 }).kind).toBe("decoded");
    const decoded = config({});
    expect(decoded.kind === "decoded" ? decoded.value.bump : undefined).toBe(254);
  });

  it(`refuses a Config whose authorities are zero or shared (${citation})`, () => {
    expect(config({ identity: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ fee: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ rotation: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ identity: 0, fee: 0, rotation: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ fee: 1 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ rotation: 1 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(config({ rotation: 2 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
  });
});
