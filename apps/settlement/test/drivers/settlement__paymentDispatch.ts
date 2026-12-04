// spec/settlement/paymentDispatch.md, "Acquire an exclusive token and retain the captured request identity"; spec/settlement/paymentDispatch.md, "A Solana binding prepare creates the first attempt for the current claim only while the outbox is ready"; spec/settlement/paymentDispatch.md, "Classify the exact executor journal result"; spec/settlement/paymentDispatch.md, "A scanner receipt commits through the canonical financial owner"
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { ConstraintViolation, D1, d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { BindingAttempts } from "@repo/ports/settlement";
import type { Driver, Options } from "../../gen/settlement__paymentDispatch.conformance.ts";
import type { Binding, Dispatch, DispatchRequest, Event, Inspection, Receipt, Target } from "../../gen/settlement__paymentDispatch.ts";
import type { Bytes32, EvmAddress } from "../../src/chain/evm/abi.ts";
import type { Digest } from "../../src/chain/solana/bytes.ts";
import { BindingAttemptsLive } from "../../src/payments/bindingAttempts.vibe";
import { type Leased, acquire, ambiguous, capture, prepare, recordSuccess, releaseAuthorized } from "../../src/payments/dispatch.vibe";
import { acknowledgeStored, indexPaymentEvent, obligationState } from "../../src/payments/ledger.vibe";
import { ownToken } from "../../src/payments/obligation.vibe";
import { inspectAttempt, recoverWith, settleAttempt } from "../../src/payments/recovery.vibe";
import { EvidenceRefused, type PaymentDeployment, type VaultAsset } from "../../src/payments/terms.vibe";
import { createEvmFixture, createSolanaFixture, hexAddress, hexHash, insertWalletAuthorization, paymentPorts, routedFetcher, seedApprovedBounty, seedVaultSnapshot, solanaAddressFromSeed, solanaSignatureFromSeed } from "../support/payments/rpc.ts";

type Outcome = "accepted" | "refused";

const PROJECT = "dispatch-conformance";
const EPOCH = Date.UTC(2031, 0, 1);
const AT = new Date(EPOCH).toISOString();
const EVM_ORDINARY_RPC = "https://dispatch-evm-ordinary.conformance.invalid";
const EVM_BOUNTY_RPC = "https://dispatch-evm-bounty.conformance.invalid";
const SOLANA_ORDINARY_RPC = "https://dispatch-solana-ordinary.conformance.invalid";
const SOLANA_BOUNTY_RPC = "https://dispatch-solana-bounty.conformance.invalid";
const EVM_VAULT = hexAddress("vault:dispatch");
const EVM_ASSET = hexAddress("asset:dispatch");
const GROSS = 400n;

const NO_BINDING: Binding = { claim: "", digest: "", address: "" };
const NO_TARGET: Target = { scope: "Ordinary", network: "Base", project: "", vault: "", obligation: 0, actor: 0, asset: "", decimals: 0, sourceDigest: "", termsDigest: "" };
const NO_RECEIPT: Receipt = { target: NO_TARGET, tx: "", eventIndex: 0, block: "", destination: "", evidenceDigest: "", finalized: false, succeeded: false, observedAsset: false };

const evmOrdinary = createEvmFixture({ projectId: PROJECT, network: "base-mainnet", chain: "base", chainId: 8453n, scope: "Ordinary", vault: EVM_VAULT, asset: EVM_ASSET, decimals: 9, rpcUrl: EVM_ORDINARY_RPC });
const evmBounty = createEvmFixture({ projectId: PROJECT, network: "base-mainnet", chain: "base", chainId: 8453n, scope: "PrivateBounty", vault: EVM_VAULT, asset: EVM_ASSET, decimals: 9, rpcUrl: EVM_BOUNTY_RPC });
const solanaOrdinary = createSolanaFixture({ projectId: PROJECT, network: "solana-mainnet", scope: "Ordinary", decimals: 9, rpcUrl: SOLANA_ORDINARY_RPC });
const solanaBounty = createSolanaFixture({ projectId: PROJECT, network: "solana-mainnet", scope: "PrivateBounty", decimals: 9, rpcUrl: SOLANA_BOUNTY_RPC });

const ACTIVE_WALLET_VIEW = {
  file: "conformance_active_wallet.sql",
  sql: `
    CREATE TABLE conformance_active_wallet (
      github_user_id TEXT NOT NULL,
      chain TEXT NOT NULL,
      claim_id TEXT NOT NULL,
      PRIMARY KEY (github_user_id, chain)
    ) STRICT;
    DROP VIEW effective_payment_wallet_claims;
    CREATE VIEW effective_payment_wallet_claims AS
    SELECT w.* FROM wallet_claims w
    JOIN conformance_active_wallet c
      ON c.github_user_id = w.github_user_id
     AND c.chain = w.chain
     AND c.claim_id = w.id;
  `,
} as const;

const clock = settableClock(EPOCH);
const memory = openMemoryD1([...readMigrations(), ACTIVE_WALLET_VIEW]);
const db = memory.database;

interface World {
  admitted: boolean;
  target: Target;
  now: number;
  obligationId: string;
  sourceDigest: Digest;
  activeClaim: string | undefined;
  lastClaim: string | null;
  storedClaims: Map<string, Binding>;
  highestToken: number;
  requests: DispatchRequest[];
  inspections: Inspection[];
  tokenToLease: Map<number, string>;
  leaseToToken: Map<string, number>;
  indexedReceipt: Receipt | undefined;
}

const fresh = (): World => ({
  admitted: false,
  target: NO_TARGET,
  now: 0,
  obligationId: "",
  sourceDigest: hexHash("dispatch:source:0").slice(2) as Digest,
  activeClaim: undefined,
  lastClaim: null,
  storedClaims: new Map(),
  highestToken: 0,
  requests: [],
  inspections: [],
  tokenToLease: new Map(),
  leaseToToken: new Map(),
  indexedReceipt: undefined,
});

let world = fresh();

const baseLayer = Layer.mergeAll(
  d1(db),
  webCrypto,
  clock.layer,
  outboundVia(routedFetcher({
    [EVM_ORDINARY_RPC]: evmOrdinary.fetcher,
    [EVM_BOUNTY_RPC]: evmBounty.fetcher,
    [SOLANA_ORDINARY_RPC]: solanaOrdinary.fetcher,
    [SOLANA_BOUNTY_RPC]: solanaBounty.fetcher,
  })),
);

const runtime = ManagedRuntime.make(Layer.mergeAll(
  Layer.provideMerge(paymentPorts({ activeClaim: () => world.activeClaim }), baseLayer),
  BindingAttemptsLive,
));

const evmAddressToReal = new Map<string, EvmAddress>();
const evmRealToAddress = new Map<string, string>();
const solAddressToReal = new Map<string, ReturnType<typeof solanaAddressFromSeed>>();
const solRealToAddress = new Map<string, string>();
const digestToReal = new Map<string, string>();
const realToDigest = new Map<string, string>();
const evmTxToReal = new Map<string, Bytes32>();
const evmRealToTx = new Map<string, string>();
const solTxToReal = new Map<string, ReturnType<typeof solanaSignatureFromSeed>>();
const solRealToTx = new Map<string, string>();

const isSolana = () => world.target.network === "Solana";

function realAddress(model: string): string {
  if (isSolana()) {
    const known = solAddressToReal.get(model);
    if (known !== undefined) return known;
    const created = solanaAddressFromSeed(`dispatch:sol:addr:${model}`);
    solAddressToReal.set(model, created);
    solRealToAddress.set(created, model);
    return created;
  }
  const known = evmAddressToReal.get(model);
  if (known !== undefined) return known;
  const created = hexAddress(`dispatch:evm:addr:${model}`);
  evmAddressToReal.set(model, created);
  evmRealToAddress.set(created, model);
  return created;
}

function modelAddress(real: string): string {
  if (real === "") return "";
  return isSolana() ? solRealToAddress.get(real) ?? real : evmRealToAddress.get(real.toLowerCase()) ?? real;
}

function realDigest(model: string): string {
  const known = digestToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`dispatch:digest:${model}`).slice(2);
  digestToReal.set(model, created);
  realToDigest.set(created, model);
  return created;
}

const modelDigest = (real: string) => real === "" ? "" : realToDigest.get(real.toLowerCase()) ?? real;

function realTx(model: string): string {
  if (model === "") return "";
  if (isSolana()) {
    const known = solTxToReal.get(model);
    if (known !== undefined) return known;
    const created = solanaSignatureFromSeed(`dispatch:sol:tx:${model}`);
    solTxToReal.set(model, created);
    solRealToTx.set(created, model);
    return created;
  }
  const known = evmTxToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`dispatch:evm:tx:${model}`);
  evmTxToReal.set(model, created);
  evmRealToTx.set(created, model);
  return created;
}

function modelTx(real: string): string {
  if (real === "") return "";
  return isSolana() ? solRealToTx.get(real) ?? real : evmRealToTx.get(real.toLowerCase()) ?? real;
}

function modelBinding(binding: Binding): Binding {
  if (binding.claim === "" && binding.digest === "" && binding.address === "") return NO_BINDING;
  return { claim: binding.claim, digest: modelDigest(binding.digest), address: modelAddress(binding.address) };
}

function realBinding(binding: Binding): Binding {
  if (binding.claim === "" && binding.digest === "" && binding.address === "") return NO_BINDING;
  return { claim: binding.claim, digest: realDigest(binding.digest), address: realAddress(binding.address) };
}

function validBinding(binding: Binding): boolean {
  return binding.claim !== "" && binding.digest !== "" && binding.address !== "";
}

function validTarget(target: Target): boolean {
  return target.project !== "" && target.vault !== "" && target.obligation > 0 && target.actor > 0 && target.asset !== "" && target.decimals >= 0 && target.sourceDigest !== "" && target.termsDigest !== "";
}

function sameTarget(left: Target, right: Target): boolean {
  return left.scope === right.scope && left.network === right.network && left.project === right.project && left.vault === right.vault && left.obligation === right.obligation && left.actor === right.actor && left.asset === right.asset && left.decimals === right.decimals && left.sourceDigest === right.sourceDigest && left.termsDigest === right.termsDigest;
}

function sameBinding(left: Binding, right: Binding): boolean {
  return left.claim === right.claim && left.digest === right.digest && left.address === right.address;
}

function sameReceipt(left: Receipt, right: Receipt): boolean {
  return sameTarget(left.target, right.target) && left.tx === right.tx && left.eventIndex === right.eventIndex && left.block === right.block && left.destination === right.destination && left.evidenceDigest === right.evidenceDigest && left.finalized === right.finalized && left.succeeded === right.succeeded && left.observedAsset === right.observedAsset;
}

function activeChain(): { readonly deployment: PaymentDeployment; readonly asset: VaultAsset } {
  if (world.target.network === "Solana") return world.target.scope === "PrivateBounty" ? solanaBounty : solanaOrdinary;
  return world.target.scope === "PrivateBounty" ? evmBounty : evmOrdinary;
}

function leasedFor(token: number): Leased | undefined {
  const lease = world.tokenToLease.get(token);
  if (lease === undefined) return undefined;
  const active = activeChain();
  return { deployment: active.deployment, asset: active.asset, obligationId: world.obligationId, lease };
}

function updateRequest(updated: DispatchRequest): void {
  world.requests = world.requests.map((entry) => entry.token === updated.token ? updated : entry);
}

async function currentLease(): Promise<{ readonly token: number; readonly leaseUntil: number }> {
  const found = await db.prepare("SELECT state, lease_token, lease_until FROM payment_outbox WHERE obligation_id = ?").bind(world.obligationId).all();
  const row = found.results[0];
  if (row === undefined || row.state !== "processing" || typeof row.lease_token !== "string" || typeof row.lease_until !== "string") return { token: 0, leaseUntil: 0 };
  const token = world.leaseToToken.get(row.lease_token) ?? 0;
  const leaseUntil = Math.round((Date.parse(row.lease_until) - EPOCH) / 1000);
  return { token, leaseUntil };
}

async function dispatched(event: Event): Promise<Outcome> {
  if (event.type === "admit") {
    if (world.admitted || !event.reservedEvidence || !validTarget(event.target)) return "refused";
    world.target = event.target;
    const isBounty = event.target.scope === "PrivateBounty";
    const fee = isBounty ? 100n : 8n;
    const sourceHex = hexHash(`dispatch:source:${event.target.sourceDigest}:${event.target.obligation}`);
    const sourceDigest = sourceHex.slice(2) as Digest;
    const active = activeChain();
    await seedVaultSnapshot(db, active.deployment, active.asset, AT);
    let obligationId: string;
    let reserveTx: string;
    if (event.target.network === "Solana") {
      const fixture = isBounty ? solanaBounty : solanaOrdinary;
      obligationId = fixture.obligationIdFor(sourceDigest);
      reserveTx = fixture.addCommitted({ txSeed: `reserve:${obligationId}`, slot: 1, source: sourceDigest, actor: BigInt(event.target.actor), gross: GROSS, fee });
    } else {
      const fixture = isBounty ? evmBounty : evmOrdinary;
      obligationId = hexHash(`dispatch:obligation:${event.target.obligation}:${event.target.scope}`);
      const tx = hexHash(`dispatch:reserve:${obligationId}`);
      fixture.addCommitted({ txHash: tx, blockNumber: 1n, logIndex: 0, obligationId: obligationId as Bytes32, actor: BigInt(event.target.actor), gross: GROSS, fee, sourceDigest: sourceHex });
      reserveTx = tx;
    }
    if (isBounty) {
      await seedApprovedBounty(db, {
        caseId: "sc_dispatch0001",
        projectId: PROJECT,
        obligationId,
        sourceDigest,
        network: active.deployment.network,
        vault: active.deployment.vault,
        asset: active.asset.address,
        decimals: active.asset.decimals,
        gross: GROSS,
        fee,
        actor: String(event.target.actor),
        at: AT,
      });
    }
    const exit = await runtime.runPromiseExit(indexPaymentEvent(active.deployment, { kind: "reserved", transactionId: reserveTx, eventIndex: 0, obligationId }));
    if (Exit.isFailure(exit)) {
      world.target = NO_TARGET;
      const error = Cause.squash(exit.cause);
      if (error instanceof EvidenceRefused) return "refused";
      throw error;
    }
    if (exit.value.kind !== "Recorded") {
      world.target = NO_TARGET;
      return "refused";
    }
    world.admitted = true;
    world.obligationId = obligationId;
    world.sourceDigest = sourceDigest;
    return "accepted";
  }

  if (!world.admitted) return "refused";
  const active = activeChain();
  const loaded = await runtime.runPromise(obligationState(active.deployment, world.obligationId));
  if (loaded === undefined) return "refused";
  const current = loaded.settlement.delivery;

  if (event.type === "advanceClock") {
    if (current.queue === "Indexed" || event.currentTime <= world.now) return "refused";
    world.now = event.currentTime;
    clock.set(EPOCH + event.currentTime * 1000);
    return "accepted";
  }

  if (event.type === "authorizeWallet") {
    if (current.queue === "Indexed" || !event.verifiedWallet || !validBinding(event.binding)) return "refused";
    const existing = world.storedClaims.get(event.binding.claim);
    if (existing !== undefined && !sameBinding(existing, event.binding)) return "refused";
    if (existing === undefined) {
      await insertWalletAuthorization(db, {
        claimId: event.binding.claim,
        githubUserId: String(world.target.actor),
        chain: active.deployment.chain,
        address: realAddress(event.binding.address),
        digest: realDigest(event.binding.digest),
        supersedes: world.lastClaim,
        at: AT,
      });
      world.lastClaim = event.binding.claim;
      world.storedClaims.set(event.binding.claim, event.binding);
    }
    world.activeClaim = event.binding.claim;
    await db.prepare("INSERT INTO conformance_active_wallet (github_user_id, chain, claim_id) VALUES (?, ?, ?) ON CONFLICT (github_user_id, chain) DO UPDATE SET claim_id = excluded.claim_id")
      .bind(String(world.target.actor), active.deployment.chain, event.binding.claim).run();
    await runtime.runPromise(releaseAuthorized(active.deployment, active.asset));
    return "accepted";
  }

  if (event.type === "clearCurrentWallet") {
    if (current.queue === "Indexed" || !event.verifiedChange || !validBinding(event.binding)) return "refused";
    if (!sameBinding(modelBinding(current.wallet), event.binding)) return "refused";
    world.activeClaim = undefined;
    await db.prepare("DELETE FROM conformance_active_wallet WHERE github_user_id = ? AND chain = ?")
      .bind(String(world.target.actor), active.deployment.chain).run();
    return "accepted";
  }

  if (event.type === "acquire") {
    if (event.token <= world.highestToken) return "refused";
    const lease = `lease-${event.token}`;
    const ok = await runtime.runPromise(acquire({ deployment: active.deployment, asset: active.asset, obligationId: world.obligationId, lease }));
    if (!ok) return "refused";
    world.highestToken = event.token;
    world.tokenToLease.set(event.token, lease);
    world.leaseToToken.set(lease, event.token);
    world.requests = world.requests.concat([{ token: event.token, phase: "LeaseRead", binding: NO_BINDING, key: "" }]);
    return "accepted";
  }

  if (event.type === "readClaim") {
    const req = world.requests.find((entry) => entry.token === event.token);
    const leased = leasedFor(event.token);
    if (req === undefined || leased === undefined || req.phase !== "LeaseRead") return "refused";
    const captured = await runtime.runPromise(capture(leased));
    if (captured === undefined) return "refused";
    updateRequest({ token: event.token, phase: "ClaimRead", binding: modelBinding(captured.binding), key: captured.key });
    return "accepted";
  }

  if (event.type === "prepare" || event.type === "reuse" || event.type === "park") {
    const req = world.requests.find((entry) => entry.token === event.token);
    const leased = leasedFor(event.token);
    if (req === undefined || leased === undefined || req.phase !== "ClaimRead") return "refused";
    if (event.type === "prepare" && event.key === "") return "refused";
    const claimed: DispatchRequest = { token: ownToken, phase: "ClaimRead", binding: realBinding(req.binding), key: req.key };
    const key = event.type === "prepare" ? event.key : "";
    const prepared = await runtime.runPromise(prepare(leased, claimed, key, event.type));
    if (event.type === "park") {
      if (prepared.kind !== "Park") return "refused";
      updateRequest({ ...req, phase: "Parked" });
      return "accepted";
    }
    if (prepared.kind !== "Send") return "refused";
    updateRequest({ ...req, phase: "AwaitReply", key: prepared.request.key });
    return "accepted";
  }

  if (event.type === "returnAmbiguous") {
    const req = world.requests.find((entry) => entry.token === event.token);
    const leased = leasedFor(event.token);
    if (req === undefined || leased === undefined || req.phase !== "AwaitReply") return "refused";
    const sent: DispatchRequest = { token: ownToken, phase: "AwaitReply", binding: realBinding(req.binding), key: req.key };
    return (await runtime.runPromise(ambiguous(leased, sent))) ? "accepted" : "refused";
  }

  if (event.type === "returnSuccess") {
    const req = world.requests.find((entry) => entry.token === event.token);
    const leased = leasedFor(event.token);
    if (req === undefined || leased === undefined || req.phase !== "AwaitReply" || event.tx === "") return "refused";
    const sent: DispatchRequest = { token: ownToken, phase: "AwaitReply", binding: realBinding(req.binding), key: req.key };
    const result = await runtime.runPromise(recordSuccess(leased, sent, realTx(event.tx)));
    return result.applied ? "accepted" : "refused";
  }

  if (event.type === "prepareBinding") {
    if (!isSolana() || event.key === "" || !validBinding(event.binding)) return "refused";
    if (!sameBinding(modelBinding(current.wallet), event.binding)) return "refused";
    const exit = await runtime.runPromiseExit(Effect.gen(function* () {
      const bindingAttempts = yield* BindingAttempts;
      const database = yield* D1;
      const statement = yield* bindingAttempts.admit({
        ledger: "Ordinary",
        attemptId: event.key,
        obligationId: world.obligationId,
        githubUserId: String(world.target.actor),
        claimId: event.binding.claim,
        at: AT,
      });
      return yield* database.run(statement);
    }));
    if (Exit.isFailure(exit)) {
      const error = Cause.squash(exit.cause);
      if (error instanceof ConstraintViolation) return "refused";
      throw error;
    }
    return exit.value === 1 ? "accepted" : "refused";
  }

  if (event.type === "recoverExecutor") {
    if (!sameTarget(event.observed.target, world.target) || event.observed.key === "") return "refused";
    const result = await runtime.runPromise(recoverWith(
      { served: active, obligationId: world.obligationId, key: event.observed.key },
      event.observed.status,
      realTx(event.observed.tx),
      world.activeClaim,
    ));
    return result.applied ? "accepted" : "refused";
  }

  if (event.type === "inspectFailure") {
    if (event.inspectionId <= 0 || world.inspections.some((entry) => entry.id === event.inspectionId)) return "refused";
    const captured = await runtime.runPromise(inspectAttempt({ served: active, obligationId: world.obligationId, key: event.key }, event.inspectionId));
    if (captured === undefined) return "refused";
    world.inspections = world.inspections.concat([{ id: event.inspectionId, key: captured.key, tx: modelTx(captured.tx) }]);
    return "accepted";
  }

  if (event.type === "settleFailure") {
    const captured = world.inspections.find((entry) => entry.id === event.inspectionId);
    if (event.inspectionId <= 0 || captured === undefined) return "refused";
    const result = await runtime.runPromise(settleAttempt(
      { served: active, obligationId: world.obligationId, key: captured.key },
      { id: captured.id, key: captured.key, tx: realTx(captured.tx) },
      { ...event.failure, tx: realTx(event.failure.tx) },
      JSON.stringify({ kind: "conformance-revert", tx: event.failure.tx }),
    ));
    return result.applied ? "accepted" : "refused";
  }

  const { receipt } = event;
  if (
    !sameTarget(receipt.target, world.target)
    || !receipt.finalized
    || !receipt.succeeded
    || !receipt.observedAsset
    || receipt.tx === ""
    || receipt.eventIndex < 0
    || receipt.block === ""
    || receipt.destination === ""
    || receipt.evidenceDigest === ""
  ) return "refused";

  if (world.indexedReceipt !== undefined) {
    if (!sameReceipt(world.indexedReceipt, receipt)) return "refused";
    const ack = await runtime.runPromise(acknowledgeStored(active.deployment, {
      kind: "paid",
      transactionId: realTx(receipt.tx),
      eventIndex: receipt.eventIndex,
      obligationId: world.obligationId,
    }));
    return ack !== undefined ? "accepted" : "refused";
  }

  const destinationReal = realAddress(receipt.destination);
  if (!current.authorized.some((binding) => binding.address === destinationReal)) return "refused";

  const isBounty = world.target.scope === "PrivateBounty";
  const fee = isBounty ? 100n : 8n;
  const txReal = realTx(receipt.tx);
  if (isSolana()) {
    const fixture = isBounty ? solanaBounty : solanaOrdinary;
    fixture.addPaid({
      txSeed: `dispatch:sol:tx:${receipt.tx}`,
      slot: 2,
      source: world.sourceDigest,
      actor: BigInt(world.target.actor),
      gross: GROSS,
      fee,
      destination: destinationReal as ReturnType<typeof solanaAddressFromSeed>,
    });
  } else {
    const fixture = isBounty ? evmBounty : evmOrdinary;
    fixture.addPaid({
      txHash: txReal as Bytes32,
      blockNumber: 2n,
      logIndex: receipt.eventIndex,
      obligationId: world.obligationId as Bytes32,
      actor: BigInt(world.target.actor),
      destination: destinationReal as EvmAddress,
      gross: GROSS,
      net: GROSS - fee,
      fee,
    });
  }
  const exit = await runtime.runPromiseExit(indexPaymentEvent(active.deployment, { kind: "paid", transactionId: txReal, eventIndex: receipt.eventIndex, obligationId: world.obligationId }));
  if (Exit.isFailure(exit)) {
    const error = Cause.squash(exit.cause);
    if (error instanceof EvidenceRefused) return "refused";
    throw error;
  }
  if (exit.value.kind !== "Recorded") return "refused";
  world.indexedReceipt = receipt;
  return "accepted";
}

async function observed(): Promise<Dispatch> {
  if (!world.admitted) {
    return {
      admitted: false,
      target: NO_TARGET,
      queue: "NeedsWallet",
      now: 0,
      token: 0,
      leaseUntil: 0,
      highestToken: 0,
      wallet: NO_BINDING,
      authorized: [],
      requests: [],
      attempts: [],
      inspections: [],
      receipt: NO_RECEIPT,
    };
  }
  const active = activeChain();
  const loaded = await runtime.runPromise(obligationState(active.deployment, world.obligationId));
  if (loaded === undefined) throw new Error("admitted obligation missing from D1");
  const delivery = loaded.settlement.delivery;
  const lease = await currentLease();
  return {
    admitted: delivery.admitted,
    target: world.target,
    queue: delivery.queue,
    now: world.now,
    token: lease.token,
    leaseUntil: lease.leaseUntil,
    highestToken: world.highestToken,
    wallet: modelBinding(delivery.wallet),
    authorized: delivery.authorized.map(modelBinding),
    requests: [...world.requests],
    attempts: delivery.attempts.map((entry) => ({
      ...entry,
      binding: modelBinding(entry.binding),
      tx: modelTx(entry.tx),
    })),
    inspections: [...world.inspections],
    receipt: world.indexedReceipt ?? NO_RECEIPT,
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    evmOrdinary.clearReceipts();
    evmBounty.clearReceipts();
    solanaOrdinary.clearTransactions();
    solanaBounty.clearTransactions();
    world = fresh();
    clock.set(EPOCH);
  },
  dispatch: (_key, event: Event) => dispatched(event),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = {
  keys: ["dispatch"],
  walks: 25,
  steps: 24,
};
