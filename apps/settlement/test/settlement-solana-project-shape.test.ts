// spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config's identity authority and fee recipient"; spec/contracts/solanaEscrow.md, "The earlier build's project grows to the current layout with new counters at zero"; spec/contracts/solanaEscrow.md, "The owner sets the cap and turns monthly commitments on or off"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { PRE_PLEDGE_PROJECT_SIZE, PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";
import { i64le, u64le, type I64, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config\'s identity authority and fee recipient"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function project(fields: { readonly owner?: number; readonly identity?: number; readonly fee?: number; readonly bindingDelay?: bigint; readonly rotationDelay?: bigint; readonly cap?: bigint; readonly enabled?: boolean }, size: number = PROJECT_SIZE) {
  const data = new Uint8Array(size);
  data.set(accountDiscriminator("Project"), 0);
  if (fields.owner !== 0) data.set(filled(fields.owner ?? 1), 8);
  if (fields.identity !== 0) data.set(filled(fields.identity ?? 2), 104);
  if (fields.fee !== 0) data.set(filled(fields.fee ?? 3), 136);
  data.set(i64le((fields.bindingDelay ?? 0n) as I64), 249);
  data.set(i64le((fields.rotationDelay ?? 0n) as I64), 298);
  data.set(u64le((fields.cap ?? 0n) as U64), 307);
  data[315] = fields.enabled === true ? 1 : 0;
  return decodeProject(account(data), program);
}

describe("solana project shape", () => {
  it(`decodes the project shapes the escrow can hold (${citation})`, () => {
    expect(project({}).kind).toBe("decoded");
    expect(project({}, PRE_PLEDGE_PROJECT_SIZE).kind).toBe("decoded");
    expect(project({ bindingDelay: 2592000n }).kind).toBe("decoded");
    expect(project({ rotationDelay: 7776000n }).kind).toBe("decoded");
    expect(project({ cap: 100n, enabled: true }).kind).toBe("decoded");
    expect(project({ cap: 100n }).kind).toBe("decoded");
    expect(project({ identity: 9 }).kind).toBe("decoded");
  });

  it(`refuses zero or shared project authorities (${citation})`, () => {
    expect(project({ owner: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(project({ identity: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(project({ fee: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(project({ identity: 1 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(project({ fee: 2 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(project({ fee: 1 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
  });

  it(`refuses delays and monthly states outside the program bounds (${citation})`, () => {
    expect(project({ bindingDelay: -1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ bindingDelay: 2592001n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ rotationDelay: -1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ rotationDelay: 7776001n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ enabled: true })).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
