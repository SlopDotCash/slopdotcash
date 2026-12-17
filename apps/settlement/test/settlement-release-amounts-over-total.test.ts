import { describe, expect, it } from "vitest";
import { releaseMonthlyReserve } from "../src/chain/solana/messages.ts";
const input = (unsettled: bigint, released: bigint) => ({ owner: "owner", authority: "authority", signature: new Uint8Array(64), approval: { program: "program", project: "project", period: 1, root: new Uint8Array(32), total: 10n, unsettled, released, network: new Uint8Array(32) } }) as never;
describe("release amounts over total",()=>{
  it("a release naming more than its total is refused",()=>{
    expect(releaseMonthlyReserve(input(8n, 3n))).toEqual({ kind: "refused", issue: "invalidAttestation" });
    expect(releaseMonthlyReserve(input(-1n, 0n))).toEqual({ kind: "refused", issue: "invalidAttestation" });
  });
});
