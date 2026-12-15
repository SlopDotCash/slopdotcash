// spec/contracts/solanaEscrow.md, "The owner sets the cap and turns monthly commitments on or off"; spec/contracts/solanaEscrow.md, "The owner commits a sponsored bounty award with the security fee charged on top"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { PRE_PLEDGE_PROJECT_SIZE, PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";
import { u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The owner sets the cap and turns monthly commitments on or off"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function project(fields: { readonly purpose?: number; readonly cap?: bigint; readonly enabled?: boolean; readonly outstanding?: bigint; readonly pledged?: bigint }, size: number = PROJECT_SIZE) {
  const data = new Uint8Array(size);
  data.set(accountDiscriminator("Project"), 0);
  data[306] = fields.purpose ?? 0;
  data.set(u64le((fields.cap ?? 0n) as U64), 307);
  data[315] = fields.enabled === true ? 1 : 0;
  data.set(u64le((fields.outstanding ?? 0n) as U64), 324);
  if (size === PROJECT_SIZE) data.set(u64le((fields.pledged ?? 0n) as U64), 332);
  return decodeProject(account(data), program);
}

describe("solana project purpose gates", () => {
  it(`decodes monthly state on ordinary projects and none on bounty projects (${citation})`, () => {
    expect(project({}).kind).toBe("decoded");
    expect(project({ cap: 100n, enabled: true, outstanding: 40n, pledged: 25n }).kind).toBe("decoded");
    expect(project({ purpose: 1 }).kind).toBe("decoded");
    expect(project({ purpose: 2 }).kind).toBe("decoded");
    expect(project({ purpose: 1 }, PRE_PLEDGE_PROJECT_SIZE).kind).toBe("decoded");
  });

  it(`refuses monthly state a bounty or sponsored project cannot hold (${citation})`, () => {
    expect(project({ purpose: 1, enabled: true, cap: 100n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ purpose: 1, cap: 100n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ purpose: 2, outstanding: 1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ purpose: 1, pledged: 1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ purpose: 2, outstanding: 1n }, PRE_PLEDGE_PROJECT_SIZE)).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
