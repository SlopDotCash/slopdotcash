// spec/contracts/solanaEscrow.md, "The owner proposes, the rotation authority confirms and anyone executes after the delay"; spec/contracts/solanaEscrow.md, "Each period has one month within the cap at admission, and outstanding gross is the sum of unsettled totals"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { MONTH_SIZE, PROJECT_SIZE, accountDiscriminator, decodeMonth, decodeProject } from "../src/chain/solana/accounts.ts";

const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const i64 = (data: Uint8Array, at: number, value: bigint) => new DataView(data.buffer).setBigInt64(at, value, true);
const u64 = (data: Uint8Array, at: number, value: bigint) => new DataView(data.buffer).setBigUint64(at, value, true);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

const project = (patch: { readonly pending?: number; readonly effectiveAt?: bigint; readonly confirmed?: boolean }): Account => {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  data.set(filled(1), 8);
  data.set(filled(2), 104);
  data.set(filled(3), 136);
  if (patch.pending !== undefined) data.set(filled(patch.pending), 257);
  i64(data, 289, patch.effectiveAt ?? 0n);
  data[297] = patch.confirmed === true ? 1 : 0;
  return account(data);
};

const month = (patch: { readonly total?: bigint; readonly committed?: bigint; readonly released?: bigint; readonly frozenAt?: bigint }): Account => {
  const data = new Uint8Array(MONTH_SIZE);
  data.set(accountDiscriminator("MonthlyAllocation"), 0);
  data.set(filled(1), 8);
  new DataView(data.buffer).setUint32(40, 202612, true);
  u64(data, 76, patch.committed ?? 40n);
  u64(data, 84, patch.total ?? 100n);
  u64(data, 92, patch.released ?? 10n);
  i64(data, 100, patch.frozenAt ?? 1796342400n);
  return account(data);
};

describe("solana account states", () => {
  it("decodes the project rotation states the program can hold", () => {
    expect(decodeProject(project({}), program).kind).toBe("decoded");
    expect(decodeProject(project({ pending: 4, effectiveAt: 123n }), program).kind).toBe("decoded");
    expect(decodeProject(project({ pending: 4, effectiveAt: 123n, confirmed: true }), program).kind).toBe("decoded");
  });

  it("refuses project rotation states the program cannot hold", () => {
    for (const bad of [project({ pending: 2, effectiveAt: 123n }), project({ pending: 1, effectiveAt: 123n }), project({ pending: 3, effectiveAt: 123n }), project({ pending: 4 }), project({ effectiveAt: 123n }), project({ confirmed: true })]) {
      expect(decodeProject(bad, program)).toEqual({ kind: "malformed", issue: "invalidState" });
    }
  });

  it("decodes the month states the program can hold and refuses the rest", () => {
    expect(decodeMonth(month({}), program).kind).toBe("decoded");
    expect(decodeMonth(month({ committed: 100n, released: 100n }), program).kind).toBe("decoded");
    for (const bad of [month({ committed: 101n }), month({ released: 41n }), month({ total: 0n, committed: 0n, released: 0n }), month({ frozenAt: 0n })]) {
      expect(decodeMonth(bad, program)).toEqual({ kind: "malformed", issue: "invalidState" });
    }
  });
});
