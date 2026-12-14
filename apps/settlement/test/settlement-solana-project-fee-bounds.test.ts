// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { describe, expect, it } from "vitest";
import type { Address } from "@repo/platform/chain/solanaWire";
import { PRE_PLEDGE_PROJECT_SIZE, PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";
import { u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"';
const program = "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ" as Address;

function project(fields: { readonly payoutFees?: bigint; readonly withdrawnGross?: bigint; readonly withdrawalFees?: bigint; readonly accruedFees?: bigint }, size: number = PROJECT_SIZE) {
  const data = new Uint8Array(size);
  data.set(accountDiscriminator("Project"), 0);
  data.set(u64le((fields.payoutFees ?? 0n) as U64), 224);
  data.set(u64le((fields.withdrawnGross ?? 0n) as U64), 232);
  data.set(u64le((fields.withdrawalFees ?? 0n) as U64), 240);
  data.set(u64le((fields.accruedFees ?? 0n) as U64), 316);
  return decodeProject({ owner: program, lamports: 1n, executable: false, data }, program);
}

describe("solana project fee bounds", () => {
  it(`decodes the fee counters the escrow can hold (${citation})`, () => {
    expect(project({}).kind).toBe("decoded");
    expect(project({ payoutFees: 2n, accruedFees: 2n }).kind).toBe("decoded");
    expect(project({ payoutFees: 2n }).kind).toBe("decoded");
    expect(project({ withdrawnGross: 100n, withdrawalFees: 2n, accruedFees: 2n }).kind).toBe("decoded");
    expect(project({ withdrawnGross: 1n, withdrawalFees: 1n, accruedFees: 1n }).kind).toBe("decoded");
    expect(project({ payoutFees: 500n, withdrawnGross: 5000n, withdrawalFees: 100n }).kind).toBe("decoded");
    expect(project({ payoutFees: 40n, withdrawnGross: 1000n, withdrawalFees: 20n, accruedFees: 60n }).kind).toBe("decoded");
    expect(project({ payoutFees: 40n, withdrawnGross: 1000n, withdrawalFees: 20n, accruedFees: 25n }, PRE_PLEDGE_PROJECT_SIZE).kind).toBe("decoded");
  });

  it(`refuses fee counters the escrow cannot hold (${citation})`, () => {
    expect(project({ withdrawnGross: 100n, withdrawalFees: 101n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ withdrawalFees: 1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ payoutFees: 2n, accruedFees: 3n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ accruedFees: 1n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ withdrawnGross: 10n, withdrawalFees: 11n, accruedFees: 12n }, PRE_PLEDGE_PROJECT_SIZE)).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
