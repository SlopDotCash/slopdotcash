// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { afterAll, beforeEach, expect, test } from "vitest";
import { Cause, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { ordinaryFeeBase, payoutFeeAccepted } from "../src/kernels/fees.ts";
import { executionSnapshot } from "../src/monthly/store.vibe";
import { indexPaymentEvent } from "../src/payments/ledger.vibe";
import { EvidenceRefused } from "../src/payments/terms.vibe";
import { awardFeeAccepted } from "../src/vault/policy.vibe";
import { createEvmFixture, hexAddress, hexHash, paymentPorts, routedFetcher, seedVaultSnapshot } from "./support/payments/rpc.ts";

// Operator decision, 14 December 2026: the pool fee stays 2%, the rate the deployed vaults charge, in every month.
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

async function reserved(fee: bigint): Promise<string> {
  const name = fee.toString();
  const obligationId = hexHash(`obligation:${name}`);
  const transactionId = hexHash(`reserve:${name}`);
  fixture.addCommitted({ txHash: transactionId, blockNumber: 1n, logIndex: 0, obligationId, actor: 9n, gross, fee, sourceDigest: hexHash(`source:${name}`) });
  const exit = await runtime.runPromiseExit(indexPaymentEvent(fixture.deployment, { kind: "reserved", transactionId, eventIndex: 0, obligationId }));
  if (Exit.isSuccess(exit)) return exit.value.kind;
  const error = Cause.squash(exit.cause);
  if (error instanceof EvidenceRefused) return error.reason;
  throw error;
}

test.each([[20_001n, "Recorded"], [100_001n, "Chain event mismatch"]] as const)("an award reserved in February 2027 with fee %s is %s", async (fee, outcome) => {
  expect(await reserved(fee)).toBe(outcome);
});

test.each(["2026-12", "2027-01", "2028-06"])("a frozen %s award charges 2%", (period) => {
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
  expect(snapshot.awards.map((award) => [award.grossBase, award.feeBase, award.netBase])).toEqual([["1000001", "20001", "980000"]]);
});

test("an award and a withdrawal in January 2027 pay 2% and never 10%", () => {
  expect(ordinaryFeeBase(gross)).toBe(20_001n);
  expect(payoutFeeAccepted(gross, 20_001n, false)).toBe(true);
  expect(payoutFeeAccepted(gross, 100_001n, false)).toBe(false);
  expect(awardFeeAccepted({ scope: "ordinary" }, gross, 20_001n)).toBe(true);
  expect(awardFeeAccepted({ scope: "ordinary" }, gross, 100_001n)).toBe(false);
});
