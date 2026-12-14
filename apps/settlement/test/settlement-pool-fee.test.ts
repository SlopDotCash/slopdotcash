// spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"; spec/settlement/payment.md, "An approved obligation retains its immutable amount and purpose"
import { afterAll, beforeEach, expect, test } from "vitest";
import { Cause, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { poolFeeBase } from "../src/kernels/fees.ts";
import { executionSnapshot } from "../src/monthly/store.vibe";
import { indexPaymentEvent, obligationState } from "../src/payments/ledger.vibe";
import { EvidenceRefused } from "../src/payments/terms.vibe";
import { awardFeeAccepted } from "../src/vault/policy.vibe";
import { createEvmFixture, hexAddress, hexHash, paymentPorts, routedFetcher, seedRewardMonth, seedVaultSnapshot } from "./support/payments/rpc.ts";

const at = "2027-02-04T00:00:00.000Z";
const rpc = "https://pool-fee-rpc.conformance.invalid";
const project = "pool-fee";
const network = "base-mainnet" as const;
const vault = hexAddress("vault:pool-fee");
const gross = 1_000_001n;
const fixture = createEvmFixture({ projectId: project, network, chain: "base", chainId: 8453n, scope: "Ordinary", vault, asset: hexAddress("asset:pool-fee"), decimals: 6, rpcUrl: rpc });
const memory = openMemoryD1(readMigrations());
const runtime = ManagedRuntime.make(Layer.provideMerge(paymentPorts(), Layer.mergeAll(d1(memory.database), webCrypto, outboundVia(routedFetcher({ [rpc]: fixture.fetcher })))));

beforeEach(async () => {
  memory.reset();
  fixture.clearReceipts();
  await seedVaultSnapshot(memory.database, fixture.deployment, fixture.asset, at);
});

afterAll(async () => {
  await runtime.dispose();
  memory.close();
});

async function reserved(month: string | undefined, fee: bigint): Promise<string> {
  const name = `${month ?? "unrecorded"}:${fee.toString()}`;
  const sourceDigest = hexHash(`source:${name}`);
  const obligationId = hexHash(`obligation:${name}`);
  const transactionId = hexHash(`reserve:${name}`);
  if (month !== undefined) await seedRewardMonth(memory.database, { projectId: project, period: month, network, vault, sourceDigest: sourceDigest.slice(2), actor: "9", gross, fee, at });
  fixture.addCommitted({ txHash: transactionId, blockNumber: 1n, logIndex: 0, obligationId, actor: 9n, gross, fee, sourceDigest });
  const exit = await runtime.runPromiseExit(indexPaymentEvent(fixture.deployment, { kind: "reserved", transactionId, eventIndex: 0, obligationId }));
  if (Exit.isSuccess(exit)) {
    if (exit.value.kind !== "Recorded") return exit.value.kind;
    const state = await runtime.runPromise(obligationState(fixture.deployment, obligationId));
    return state === undefined ? "missing" : `${exit.value.kind} ${state.settlement.payment.purpose}`;
  }
  const error = Cause.squash(exit.cause);
  if (error instanceof EvidenceRefused) return error.reason;
  throw error;
}

test.each([
  ["2026-12", 20_001n, "Recorded Ordinary"],
  ["2026-12", 100_001n, "Chain event mismatch"],
  ["2026-12", 20_000n, "Held"],
  ["2027-01", 100_001n, "Recorded RaisedOrdinary"],
  ["2027-01", 100_000n, "Chain event mismatch"],
  ["2027-01", 20_001n, "Chain event mismatch"],
  ["2027-01", 20_000n, "Chain event mismatch"],
  [undefined, 20_001n, "Recorded Ordinary"],
  [undefined, 100_001n, "Recorded RaisedOrdinary"],
  [undefined, 50_000n, "Chain event mismatch"],
] as const)("an award of reward month %s reserved with fee %s in February 2027 is %s", async (month, fee, outcome) => {
  expect(await reserved(month, fee)).toBe(outcome);
});

test.each([["2026-12", "20001", "980000"], ["2027-01", "100001", "900000"]])("a frozen %s award charges %s and pays %s", (period, feeBase, netBase) => {
  const snapshot = runtime.runSync(executionSnapshot({
    base: { projectId: project, period, manifestSha256: "a".repeat(64), sourceSnapshotSha256: "b".repeat(64), capBase: "2000000" },
    rows: [{ githubUserId: "9", login: "member-9", grossBase: gross, sourceDigest: "c".repeat(64) }],
    allocationSequence: 0,
    trigger: "automatic",
    manifestSha256: "a".repeat(64),
    network,
    vault,
    asset: fixture.asset.address,
    frozenAt: at,
  }));
  expect(snapshot.awards.map((award) => [award.grossBase, award.feeBase, award.netBase])).toEqual([["1000001", feeBase, netBase]]);
});

test("a committed award pays with the fee of either rate, and a prize or bounty vault keeps its own", () => {
  const fees = [20_001n, 100_001n, 50_000n];
  const ordinary = { scope: "ordinary" } as const;
  expect(fees.map((fee) => awardFeeAccepted(ordinary, gross, fee))).toEqual([true, true, false]);
  expect(fees.map((fee) => awardFeeAccepted({ ...ordinary, kind: "prize" }, gross, fee))).toEqual([true, false, false]);
  expect([poolFeeBase(4n, 0), 1n].map((fee) => awardFeeAccepted({ scope: "security-bounty" }, 4n, fee))).toEqual([true, true]);
  expect(awardFeeAccepted({ scope: "security-bounty" }, 1_000_000n, 100_000n)).toBe(false);
});
