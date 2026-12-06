// spec/frontend/ownerMonthly.md, "An October award batch preserves every reviewed source and requires an exact finalized receipt"
import { bytes32, escrowAbi } from "@repo/settlement/chain/evm/abi";
import type { CommitmentPlan } from "@repo/settlement/client";
import { type Hex, decodeFunctionData, encodeAbiParameters, keccak256 } from "viem";
import { describe, expect, it } from "vitest";
import {
  type AwardReservationPlan,
  type AwardReservationReceipt,
  awardReservationsMatch,
  ownerAwardBatchFinalized,
  ownerAwardBatchMatches,
  reviewedAwardCalls,
} from "../../gen/frontend__ownerMonthly.ts";
import { awardReservationOf, prepareOwnerAwardReservationBatch } from "../../src/wallets/owner/awardReservationEvidence.ts";
import { slotOfText, textOfSlot } from "../../src/wallets/owner/flowSlots.ts";
import { type EvmAwardBatchPlan, planOf, planText } from "../../src/wallets/owner/ownerPlans.schema.ts";

function word(value: number) {
  const result = bytes32(`0x${value.toString(16).padStart(64, "0")}`);
  if (result === undefined) throw new Error("Invalid fixture digest");
  return result;
}

const scope = {
  project: "slopdotcash",
  cycle: "2026-10",
  network: "base-mainnet",
  chainId: 8453,
  vault: "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36",
  asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  owner: "0x0000000000000000000000000000000000000001",
  revision: 14,
  manifest: word(150).slice(2),
  snapshot: word(151).slice(2),
} satisfies EvmAwardBatchPlan["scope"];

function awardAt(index: number) {
  return awardReservationOf({
    name: "AwardCommitted",
    id: word(index + 1),
    actor: 18_446_744_073_709_551_100n - BigInt(index),
    sourceDigest: word(index + 201),
    gross: 333_333n,
    fee: 6_667n,
  });
}

const first = awardAt(0);
const second = awardAt(1);
const rest = Array.from({ length: 73 }, (_, index) => awardAt(index + 2));
const awards = [first, second, ...rest];
const plan: AwardReservationPlan = { scope, awards };
const receipt: AwardReservationReceipt = { scope, awards, requestMatches: true, atomic: true, canonical: true, finalized: true, succeeded: true };
const actorCensus = awards.map(({ actor }) => actor);

function fundedPlan(row: typeof first): CommitmentPlan {
  return {
    schemaVersion: "2",
    projectId: scope.project,
    cycleId: scope.cycle,
    manifestSha256: scope.manifest,
    snapshotSha256: scope.snapshot,
    deployment: { network: scope.network, asset: scope.asset, owner: scope.owner, vault: scope.vault },
    award: { githubUserId: row.actor, login: row.actor, sourceDigest: row.source.slice(2), gross: row.gross, fee: row.fee, net: "326666" },
  };
}

const fundedPlans = awards.map(fundedPlan);

describe("a reviewed Base October award group", () => {
  it("keeps all 75 frozen award identities, amounts and zero-value calls", () => {
    const calls = reviewedAwardCalls(plan);
    expect(calls).toHaveLength(75);
    expect(calls.every((call) => call.vault === scope.vault && call.value === "0x0")).toBe(true);
    expect(calls.map((call) => call.award)).toEqual(awards);
    expect(ownerAwardBatchMatches(plan, scope, calls, true, true)).toBe(true);
    expect(ownerAwardBatchFinalized(plan, receipt)).toBe(true);
  });

  it("reconstructs the actual commitment calldata from all authenticated funded plans", () => {
    const prepared = prepareOwnerAwardReservationBatch(scope, actorCensus, fundedPlans);
    expect(prepared).toBeDefined();
    if (prepared === undefined) throw new Error("Funded owner plan was refused");
    expect(prepared.calls).toHaveLength(75);
    for (const [index, call] of prepared.calls.entries()) {
      const { functionName, args } = decodeFunctionData({ abi: escrowAbi, data: call.data as Hex });
      const id = keccak256(encodeAbiParameters(
        [{ type: "uint256" }, { type: "address" }, { type: "bytes32" }],
        [8453n, scope.vault as Hex, awards[index].source as Hex],
      ));
      expect(functionName).toBe("commitAward");
      expect(prepared.plan.awards[index].id).toBe(id);
      expect([call.to, call.value]).toEqual([scope.vault, "0x0"]);
      expect(args).toEqual([id, BigInt(actorCensus[index]), 333_333n, awards[index].source]);
    }
  });

  it("preserves the full 75-award plan through the production recovery slot", () => {
    const prepared = prepareOwnerAwardReservationBatch(scope, actorCensus, fundedPlans);
    if (prepared === undefined) throw new Error("Funded owner plan was refused");
    const terms: EvmAwardBatchPlan = { kind: "evmAwardBatch", scope, awards: prepared.plan.awards, calls: prepared.calls, prePromptBlock: "66865068" };
    const slot = { account: 4242, plan: planText(terms), attempt: { identity: "synthetic-attempt", bytesId: "synthetic-plan", hash: "synthetic-reference", candidate: "" } };
    expect(slotOfText(textOfSlot(slot))).toEqual({ kind: "owned", slot });
    expect(planOf(slot.plan)).toEqual(terms);
  });

  it("refuses missing, forged, unfunded or off-scope inputs before constructing the call", () => {
    const [head, ...tail] = fundedPlans;
    expect(prepareOwnerAwardReservationBatch(scope, actorCensus, tail)).toBeUndefined();
    expect(prepareOwnerAwardReservationBatch(scope, actorCensus, [tail[0], head, ...tail.slice(1)])).toBeUndefined();
    expect(prepareOwnerAwardReservationBatch(scope, [], [])).toBeUndefined();
    expect(prepareOwnerAwardReservationBatch(scope, actorCensus, [{ ...head, projectId: "other" }, ...tail])).toBeUndefined();
    expect(prepareOwnerAwardReservationBatch(scope, actorCensus, [{ ...head, deployment: { ...scope, asset: scope.owner } }, ...tail])).toBeUndefined();
    expect(prepareOwnerAwardReservationBatch(scope, actorCensus, [{ ...head, award: { ...head.award, sourceDigest: tail[0].award.sourceDigest } }, ...tail])).toBeUndefined();
    const invalid = [
      { githubUserId: "0" },
      { githubUserId: "18446744073709551616" },
      { sourceDigest: "0".repeat(64) },
      { gross: "0" },
      { fee: "6666" },
      { net: "326667" },
    ];
    for (const changed of invalid) {
      const selected = [changed.githubUserId ?? actorCensus[0], ...actorCensus.slice(1)];
      expect(prepareOwnerAwardReservationBatch(scope, selected, [{ ...head, award: { ...head.award, ...changed } }, ...tail])).toBeUndefined();
    }
  });

  it("refuses stale authority, altered calls, wallet capability changes and absent consent", () => {
    const calls = reviewedAwardCalls(plan);
    expect(ownerAwardBatchMatches(plan, { ...scope, revision: 15 }, calls, true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, { ...scope, snapshot: word(500) }, calls, true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, { ...scope, owner: scope.vault }, calls, true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, { ...scope, chainId: 1 }, calls, true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, scope, calls, false, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, scope, calls, true, false)).toBe(false);
    expect(ownerAwardBatchMatches(plan, scope, [{ vault: scope.vault, value: "0x1", award: first }, ...calls.slice(1)], true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, scope, [{ vault: scope.owner, value: "0x0", award: first }, ...calls.slice(1)], true, true)).toBe(false);
    expect(ownerAwardBatchMatches(plan, scope, calls.slice(1), true, true)).toBe(false);
  });

  it.each(["actor", "id", "source"] as const)("refuses a repeated %s", (field) => {
    const repeated = [first, { ...second, [field]: first[field] }, ...rest];
    const invalid: AwardReservationPlan = { ...plan, awards: repeated };
    expect(ownerAwardBatchMatches(invalid, scope, reviewedAwardCalls(invalid), true, true)).toBe(false);
    expect(ownerAwardBatchFinalized(invalid, { ...receipt, awards: repeated })).toBe(false);
  });

  it("keeps a partial, reordered, spoofed or nonfinal receipt unresolved", () => {
    expect(ownerAwardBatchFinalized(plan, { ...receipt, awards: awards.slice(1) })).toBe(false);
    expect(ownerAwardBatchFinalized(plan, { ...receipt, awards: [second, first, ...rest] })).toBe(false);
    expect(ownerAwardBatchFinalized(plan, { ...receipt, awards: [{ ...first, gross: "333332" }, second, ...rest] })).toBe(false);
    expect(ownerAwardBatchFinalized(plan, { ...receipt, awards: [{ ...first, fee: "6666" }, second, ...rest] })).toBe(false);
    expect(ownerAwardBatchFinalized(plan, { ...receipt, awards: [...awards, first] })).toBe(false);
    expect(ownerAwardBatchFinalized(plan, { ...receipt, scope: { ...scope, vault: scope.owner } })).toBe(false);
    for (const field of ["requestMatches", "atomic", "canonical", "finalized", "succeeded"] as const) {
      expect(ownerAwardBatchFinalized(plan, { ...receipt, [field]: false })).toBe(false);
    }
  });

  it("matches the single-award evidence through the same adapter", () => {
    expect(first.actor).toBe("18446744073709551100");
    expect(awardReservationsMatch([first], [first])).toBe(true);
    expect(awardReservationsMatch([first], [second])).toBe(false);
    expect(awardReservationsMatch([], [])).toBe(false);
    const empty = { actor: "", id: "", source: "", gross: "", fee: "" };
    expect(awardReservationsMatch([empty], [empty])).toBe(false);
  });
});
