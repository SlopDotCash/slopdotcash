// spec/settlement/composition.md, "A verified deposit can fund a walletless award"; spec/settlement/composition.md, "Current and historical consent belong to the shared outbox"; spec/settlement/composition.md, "An exact finalized event records one receipt and consumes the matching reserve"
import { Cause, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/settlement__composition.conformance.ts";
import type { Event, Settlement } from "../../gen/settlement__composition.ts";
import type { Amount } from "../../gen/settlement__money.ts";
import type { Payment, PaymentRail, Purpose } from "../../gen/settlement__payment.ts";
import type { Binding, Dispatch, DispatchRequest, Receipt, Target } from "../../gen/settlement__paymentDispatch.ts";
import type { Vault } from "../../gen/settlement__vault.ts";
import type { Bytes32, EvmAddress } from "../../src/chain/evm/abi.ts";
import { fromAmount, toAmount } from "../../src/kernels/amounts.ts";
import { bountyFeeBase, bountyResearcherBase, ordinaryFeeBase, poolFeeBase, privateSplitPossibleBase, securityFeeOnTopBase } from "../../src/kernels/fees.ts";
import { type Leased, acquire, ambiguous, capture, prepare, recordSuccess, releaseAuthorized } from "../../src/payments/dispatch.vibe";
import { indexPaymentEvent, obligationState } from "../../src/payments/ledger.vibe";
import { ownToken } from "../../src/payments/obligation.vibe";
import { EvidenceRefused } from "../../src/payments/terms.vibe";
import { createEvmFixture, hexAddress, hexHash, insertWalletAuthorization, paymentPorts, routedFetcher, seedApprovedBounty, seedRewardMonth, seedVaultSnapshot } from "../support/payments/rpc.ts";

type Outcome = "accepted" | "refused";

const RAISED_MONTH = 202701;
const PROJECT = "composition-conformance";
const NETWORK = "base-mainnet" as const;
const CHAIN = "base" as const;
const VAULT = hexAddress("vault:composition");
const ASSET = hexAddress("asset:composition");
const EPOCH = Date.UTC(2031, 0, 1);
const AT = new Date(EPOCH).toISOString();
const ORDINARY_RPC = "https://ordinary-rpc.conformance.invalid";
const BOUNTY_RPC = "https://bounty-rpc.conformance.invalid";
const SPONSORED_RPC = "https://sponsored-rpc.conformance.invalid";

const NO_BINDING: Binding = { claim: "", digest: "", address: "" };
const NO_TARGET: Target = { scope: "Ordinary", network: "Base", project: "", vault: "", obligation: 0, actor: 0, asset: "", decimals: 0, sourceDigest: "", termsDigest: "" };
const NO_RECEIPT: Receipt = { target: NO_TARGET, tx: "", eventIndex: 0, block: "", destination: "", evidenceDigest: "", finalized: false, succeeded: false, observedAsset: false };
const INITIAL_TARGET: Target = { scope: "Ordinary", network: "Base", project: "project", vault: "vault", obligation: 1, actor: 9, asset: "asset", decimals: 9, sourceDigest: "source", termsDigest: "terms" };

const INITIAL_PAYMENT: Payment = {
  configured: false,
  phase: "AwaitingWallet",
  purpose: "Ordinary",
  rail: "OrdinaryVault",
  feeRecipient: "fees",
  obligation: 1,
  vault: "vault",
  asset: "asset",
  target: INITIAL_TARGET,
  vaultReceipt: NO_RECEIPT,
  recipient: "",
  gross: [0],
  principal: [0],
  fee: [0],
  consent: 0,
  request: 1,
  attempt: 0,
  attempts: [],
  failedAttempts: [],
  canonical: 0,
  finalizedHeight: 0,
  observedPrincipal: [0],
  observedFee: [0],
  fullRailReleased: false,
};

const INITIAL_DISPATCH: Dispatch = {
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

const ordinaryFixture = createEvmFixture({ projectId: PROJECT, network: NETWORK, chain: CHAIN, chainId: 8453n, scope: "Ordinary", vault: VAULT, asset: ASSET, decimals: 9, rpcUrl: ORDINARY_RPC });
const bountyFixture = createEvmFixture({ projectId: PROJECT, network: NETWORK, chain: CHAIN, chainId: 8453n, scope: "PrivateBounty", vault: VAULT, asset: ASSET, decimals: 9, rpcUrl: BOUNTY_RPC });
const sponsoredFixture = createEvmFixture({ projectId: PROJECT, network: NETWORK, chain: CHAIN, chainId: 8453n, scope: "PrivateBounty", feeMode: "charged-on-top", vault: VAULT, asset: ASSET, decimals: 9, rpcUrl: SPONSORED_RPC });

const clock = settableClock(EPOCH);
const memory = openMemoryD1(readMigrations());
const db = memory.database;

interface World {
  deposited: bigint;
  receipts: number[];
  configured: boolean;
  admitted: boolean;
  purpose: Purpose;
  rail: PaymentRail;
  gross: Amount;
  target: Target;
  obligationId: Bytes32;
  activeClaim: string | undefined;
  lastClaim: string | null;
  storedClaims: Map<string, Binding>;
  highestToken: number;
  requests: DispatchRequest[];
  tokenToLease: Map<number, string>;
  leaseToToken: Map<string, number>;
  paidReceipt: number;
  paidScanner: Receipt | undefined;
}

const fresh = (): World => ({
  deposited: 0n,
  receipts: [],
  configured: false,
  admitted: false,
  purpose: "Ordinary",
  rail: "OrdinaryVault",
  gross: [0],
  target: INITIAL_TARGET,
  obligationId: hexHash("obligation:composition:0"),
  activeClaim: undefined,
  lastClaim: null,
  storedClaims: new Map(),
  highestToken: 0,
  requests: [],
  tokenToLease: new Map(),
  leaseToToken: new Map(),
  paidReceipt: 0,
  paidScanner: undefined,
});

let world = fresh();

const runtime = ManagedRuntime.make(Layer.provideMerge(
  paymentPorts({ activeClaim: () => world.activeClaim }),
  Layer.mergeAll(
    d1(db),
    webCrypto,
    clock.layer,
    outboundVia(routedFetcher({ [ORDINARY_RPC]: ordinaryFixture.fetcher, [BOUNTY_RPC]: bountyFixture.fetcher, [SPONSORED_RPC]: sponsoredFixture.fetcher })),
  ),
));

const addressToReal = new Map<string, EvmAddress>();
const realToAddress = new Map<string, string>();
const digestToReal = new Map<string, string>();
const realToDigest = new Map<string, string>();
const txToReal = new Map<string, Bytes32>();
const realToTx = new Map<string, string>();

function sponsoredPrincipalBase(gross: bigint): bigint {
  return (gross * 10000n) / 11500n;
}

function sponsoredFeeFromGrossBase(gross: bigint): bigint {
  return securityFeeOnTopBase(sponsoredPrincipalBase(gross));
}

function sponsoredSplitPossibleBase(gross: bigint): boolean {
  const principal = sponsoredPrincipalBase(gross);
  return principal > 0n && principal + securityFeeOnTopBase(principal) === gross;
}

function realAddress(model: string): EvmAddress {
  const known = addressToReal.get(model);
  if (known !== undefined) return known;
  const created = hexAddress(`composition:address:${model}`);
  addressToReal.set(model, created);
  realToAddress.set(created, model);
  return created;
}

function realDigest(model: string): string {
  const known = digestToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`composition:digest:${model}`).slice(2);
  digestToReal.set(model, created);
  realToDigest.set(created, model);
  return created;
}

function realTx(model: string): Bytes32 {
  const known = txToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`composition:tx:${model}`);
  txToReal.set(model, created);
  realToTx.set(created, model);
  return created;
}

const modelAddress = (real: string) => real === "" ? "" : realToAddress.get(real.toLowerCase()) ?? real;
const modelDigest = (real: string) => real === "" ? "" : realToDigest.get(real.toLowerCase()) ?? real;
const modelTx = (real: string) => real === "" ? "" : realToTx.get(real.toLowerCase()) ?? real;

function modelBinding(binding: Binding): Binding {
  if (binding.claim === "" && binding.digest === "" && binding.address === "") return NO_BINDING;
  return { claim: binding.claim, digest: modelDigest(binding.digest), address: modelAddress(binding.address) };
}

function realBinding(binding: Binding): Binding {
  if (binding.claim === "" && binding.digest === "" && binding.address === "") return NO_BINDING;
  return { claim: binding.claim, digest: realDigest(binding.digest), address: realAddress(binding.address) };
}

function validAmount(amount: Amount): boolean {
  return amount.length > 0 && amount.every((limb) => Number.isSafeInteger(limb) && limb >= 0 && limb <= 999) && (amount.length === 1 || amount[amount.length - 1] > 0);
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

function ordinaryPoolFee(gross: bigint): bigint {
  return poolFeeBase(gross, world.purpose === "RaisedOrdinary" ? RAISED_MONTH : 0);
}

function fixture() {
  if (world.rail === "SponsoredBountyVault") return sponsoredFixture;
  return world.rail === "StandardBountyVault" ? bountyFixture : ordinaryFixture;
}

function leasedFor(token: number): Leased | undefined {
  const lease = world.tokenToLease.get(token);
  if (lease === undefined) return undefined;
  const active = fixture();
  return { deployment: active.deployment, asset: active.asset, obligationId: world.obligationId, lease };
}

async function currentOutboxLease(): Promise<number> {
  const found = await db.prepare("SELECT state, lease_token FROM payment_outbox WHERE obligation_id = ?").bind(world.obligationId).all();
  const row = found.results[0];
  if (row === undefined || row.state !== "processing" || typeof row.lease_token !== "string") return 0;
  return world.leaseToToken.get(row.lease_token) ?? 0;
}

function updateRequest(updated: DispatchRequest): void {
  world.requests = world.requests.map((entry) => entry.token === updated.token ? updated : entry);
}

async function dispatched(event: Event): Promise<Outcome> {
  if (event.type === "deposit") {
    if (!event.finalized || event.receipt <= 0 || world.receipts.includes(event.receipt) || event.asset !== "asset" || !validAmount(event.amount)) return "refused";
    const value = fromAmount(event.amount);
    if (value <= 0n) return "refused";
    world.deposited += value;
    world.receipts = world.receipts.concat([event.receipt]);
    await db.prepare("UPDATE vault_snapshots SET total_deposited = ?, free_balance = ? WHERE project_id = ? AND network = ? AND vault = ?")
      .bind(world.deposited.toString(), world.deposited.toString(), PROJECT, NETWORK, VAULT).run();
    return "accepted";
  }

  if (event.type === "configure") {
    if (world.admitted || world.configured) return "refused";
    if (event.rail === "DirectStandard" || event.rail === "DirectFull") return "refused";
    if (!validAmount(event.gross)) return "refused";
    const gross = fromAmount(event.gross);
    if (gross <= 0n || !validTarget(event.target) || event.target.vault !== "vault" || event.target.asset !== "asset") return "refused";
    const ordinaryMatch = (event.purpose === "Ordinary" || event.purpose === "RaisedOrdinary" && poolFeeBase(gross, RAISED_MONTH) !== ordinaryFeeBase(gross)) && event.rail === "OrdinaryVault";
    const bountyMatch = event.purpose === "PrivateStandard" && event.rail === "StandardBountyVault" && privateSplitPossibleBase(gross);
    const sponsoredMatch = event.purpose === "PrivateSponsored" && event.rail === "SponsoredBountyVault" && sponsoredSplitPossibleBase(gross);
    if (!ordinaryMatch && !bountyMatch && !sponsoredMatch) return "refused";
    world.configured = true;
    world.purpose = event.purpose;
    world.rail = event.rail;
    world.gross = [...event.gross];
    world.target = { ...event.target, scope: event.rail === "StandardBountyVault" || event.rail === "SponsoredBountyVault" ? "PrivateBounty" : "Ordinary" };
    return "accepted";
  }

  if (event.type === "reserve") {
    if (!world.configured || world.admitted) return "refused";
    const gross = fromAmount(world.gross);
    if (world.deposited < gross || world.target.actor <= 0 || world.target.obligation <= 0) return "refused";
    const active = fixture();
    const isBounty = world.rail === "StandardBountyVault" || world.rail === "SponsoredBountyVault";
    const fee = world.rail === "SponsoredBountyVault" ? sponsoredFeeFromGrossBase(gross) : world.rail === "StandardBountyVault" ? bountyFeeBase(gross) : ordinaryPoolFee(gross);
    const obligationId = hexHash(`composition:obligation:${world.target.obligation}:${world.target.scope}`);
    const sourceDigest = hexHash(`composition:source:${world.target.sourceDigest}:${world.target.obligation}`);
    const reserveTx = hexHash(`composition:reserve:${world.target.obligation}`);
    await seedVaultSnapshot(db, active.deployment, active.asset, AT);
    if (isBounty) {
      await seedApprovedBounty(db, {
        caseId: "sc_composition1",
        projectId: PROJECT,
        obligationId,
        sourceDigest: sourceDigest.slice(2),
        network: NETWORK,
        vault: VAULT,
        asset: ASSET,
        decimals: active.asset.decimals,
        gross,
        fee,
        actor: String(world.target.actor),
        at: AT,
      });
    }
    if (world.purpose === "RaisedOrdinary") await seedRewardMonth(db, { projectId: PROJECT, period: "2027-01", network: NETWORK, vault: VAULT, sourceDigest: sourceDigest.slice(2), actor: String(world.target.actor), gross, fee, at: AT });
    active.addCommitted({ txHash: reserveTx, blockNumber: 1n, logIndex: 0, obligationId, actor: BigInt(world.target.actor), gross, fee, sourceDigest });
    const exit = await runtime.runPromiseExit(indexPaymentEvent(active.deployment, { kind: "reserved", transactionId: reserveTx, eventIndex: 0, obligationId }));
    if (Exit.isFailure(exit)) {
      const error = Cause.squash(exit.cause);
      if (error instanceof EvidenceRefused) return "refused";
      throw error;
    }
    if (exit.value.kind !== "Recorded") return "refused";
    world.admitted = true;
    world.obligationId = obligationId;
    return "accepted";
  }

  if (event.type === "updateDelivery") {
    if (!world.admitted) return "refused";
    const active = fixture();
    const loaded = await runtime.runPromise(obligationState(active.deployment, world.obligationId));
    if (loaded === undefined) return "refused";
    const { update } = event;

    if (update.tag === "SetWallet") {
      if (loaded.settlement.delivery.queue === "Indexed") return "refused";
      const binding: Binding = { claim: update.claim, digest: update.digest, address: update.address };
      if (binding.claim === "" || binding.digest === "" || binding.address === "") return "refused";
      const existing = world.storedClaims.get(binding.claim);
      if (existing !== undefined && !sameBinding(existing, binding)) return "refused";
      if (existing === undefined) {
        await insertWalletAuthorization(db, {
          claimId: binding.claim,
          githubUserId: String(world.target.actor),
          chain: CHAIN,
          address: realAddress(binding.address),
          digest: realDigest(binding.digest),
          supersedes: world.lastClaim,
          at: AT,
        });
        world.lastClaim = binding.claim;
        world.storedClaims.set(binding.claim, binding);
      }
      world.activeClaim = binding.claim;
      await runtime.runPromise(releaseAuthorized(active.deployment, active.asset));
      return "accepted";
    }

    if (update.tag === "TakeLease") {
      if (update.token <= world.highestToken) return "refused";
      const lease = `lease-${update.token}`;
      const ok = await runtime.runPromise(acquire({ deployment: active.deployment, asset: active.asset, obligationId: world.obligationId, lease }));
      if (!ok) return "refused";
      world.highestToken = update.token;
      world.tokenToLease.set(update.token, lease);
      world.leaseToToken.set(lease, update.token);
      world.requests = world.requests.concat([{ token: update.token, phase: "LeaseRead", binding: NO_BINDING, key: "" }]);
      return "accepted";
    }

    const req = world.requests.find((entry) => entry.token === update.token);
    const leased = leasedFor(update.token);
    if (req === undefined || leased === undefined) return "refused";

    if (update.tag === "CaptureClaim") {
      if (req.phase !== "LeaseRead") return "refused";
      const captured = await runtime.runPromise(capture(leased));
      if (captured === undefined) return "refused";
      updateRequest({ token: update.token, phase: "ClaimRead", binding: modelBinding(captured.binding), key: captured.key });
      return "accepted";
    }

    if (update.tag === "PrepareKey") {
      if (req.phase !== "ClaimRead" || update.key === "") return "refused";
      const claimed: DispatchRequest = { token: ownToken, phase: "ClaimRead", binding: realBinding(req.binding), key: req.key };
      const prepared = await runtime.runPromise(prepare(leased, claimed, update.key, "prepare"));
      if (prepared.kind !== "Send") return "refused";
      updateRequest({ ...req, phase: "AwaitReply", key: update.key });
      return "accepted";
    }

    if (update.tag === "NoteAmbiguity") {
      if (req.phase !== "AwaitReply") return "refused";
      const sent: DispatchRequest = { token: ownToken, phase: "AwaitReply", binding: realBinding(req.binding), key: req.key };
      return (await runtime.runPromise(ambiguous(leased, sent))) ? "accepted" : "refused";
    }

    if (req.phase !== "AwaitReply" || update.tx === "") return "refused";
    const sent: DispatchRequest = { token: ownToken, phase: "AwaitReply", binding: realBinding(req.binding), key: req.key };
    const result = await runtime.runPromise(recordSuccess(leased, sent, realTx(update.tx)));
    return result.applied ? "accepted" : "refused";
  }

  if (!world.admitted) return "refused";
  const active = fixture();
  const loaded = await runtime.runPromise(obligationState(active.deployment, world.obligationId));
  if (loaded === undefined || loaded.settlement.delivery.queue === "Indexed") return "refused";
  const { scanner, amounts, receipt } = event.evidence;
  if (
    receipt <= 0
    || world.receipts.includes(receipt)
    || !scanner.finalized
    || !scanner.succeeded
    || !scanner.observedAsset
    || scanner.tx === ""
    || scanner.eventIndex < 0
    || scanner.block === ""
    || scanner.destination === ""
    || scanner.evidenceDigest === ""
    || amounts.feeRecipient !== "fees"
    || amounts.height <= 0
    || amounts.obligation !== world.target.obligation
    || !sameTarget(scanner.target, world.target)
    || !validAmount(amounts.gross)
    || !validAmount(amounts.principal)
    || !validAmount(amounts.fee)
  ) return "refused";
  const destinationReal = realAddress(scanner.destination);
  if (!loaded.settlement.delivery.authorized.some((binding) => binding.address === destinationReal)) return "refused";

  const txHash = realTx(scanner.tx);
  active.addPaid({
    txHash,
    blockNumber: BigInt(amounts.height),
    logIndex: scanner.eventIndex,
    obligationId: world.obligationId,
    actor: BigInt(scanner.target.actor),
    destination: destinationReal,
    gross: fromAmount(amounts.gross),
    net: fromAmount(amounts.principal),
    fee: fromAmount(amounts.fee),
  });
  const exit = await runtime.runPromiseExit(indexPaymentEvent(active.deployment, { kind: "paid", transactionId: txHash, eventIndex: scanner.eventIndex, obligationId: world.obligationId }));
  if (Exit.isFailure(exit)) {
    const error = Cause.squash(exit.cause);
    if (error instanceof EvidenceRefused) return "refused";
    throw error;
  }
  if (exit.value.kind !== "Recorded") return "refused";
  world.receipts = world.receipts.concat([receipt]);
  world.paidReceipt = receipt;
  world.paidScanner = scanner;
  return "accepted";
}

async function observed(): Promise<Settlement> {
  if (!world.admitted) {
    const deposited = toAmount(world.deposited);
    const vault: Vault = {
      id: "vault",
      obligations: [],
      reservations: [],
      settled: [],
      receipts: [...world.receipts],
      asset: "asset",
      refund: "owner",
      free: deposited,
      reserved: [0],
      paid: [0],
      refunded: [0],
      deposited,
      reservation: false,
    };
    if (!world.configured) return { vault, payment: INITIAL_PAYMENT, delivery: INITIAL_DISPATCH };
    const gross = fromAmount(world.gross);
    const fee = toAmount(world.rail === "SponsoredBountyVault" ? sponsoredFeeFromGrossBase(gross) : world.rail === "StandardBountyVault" ? bountyFeeBase(gross) : ordinaryPoolFee(gross));
    const principal = toAmount(world.rail === "SponsoredBountyVault" ? sponsoredPrincipalBase(gross) : world.rail === "StandardBountyVault" ? bountyResearcherBase(gross) : gross - ordinaryPoolFee(gross));
    return {
      vault,
      payment: {
        ...INITIAL_PAYMENT,
        configured: true,
        purpose: world.purpose,
        rail: world.rail,
        obligation: world.target.obligation,
        vault: world.target.vault,
        asset: world.target.asset,
        target: world.target,
        gross: [...world.gross],
        principal,
        fee,
      },
      delivery: INITIAL_DISPATCH,
    };
  }

  const active = fixture();
  const loaded = await runtime.runPromise(obligationState(active.deployment, world.obligationId));
  if (loaded === undefined) throw new Error("reserved obligation missing from D1");
  const { vault, payment, delivery } = loaded.settlement;
  const gross = fromAmount(world.gross);
  const free = toAmount(world.deposited - gross);
  const deposited = toAmount(world.deposited);
  const token = await currentOutboxLease();
  const receipt = world.paidScanner ?? NO_RECEIPT;

  return {
    vault: {
      ...vault,
      id: "vault",
      asset: "asset",
      refund: "owner",
      obligations: [world.target.obligation],
      reservations: vault.reservations.map((entry) => ({ ...entry, obligation: world.target.obligation })),
      settled: vault.settled.map((entry) => ({
        ...entry,
        obligation: world.target.obligation,
        recipient: modelAddress(entry.recipient),
        receipt: world.paidReceipt,
        transaction: modelTx(entry.transaction),
      })),
      receipts: [...world.receipts],
      free,
      deposited,
    },
    payment: {
      ...payment,
      obligation: world.target.obligation,
      vault: "vault",
      asset: "asset",
      target: world.target,
      vaultReceipt: receipt,
    },
    delivery: {
      ...delivery,
      target: world.target,
      now: 0,
      token,
      leaseUntil: token > 0 ? 60 : 0,
      highestToken: world.highestToken,
      wallet: modelBinding(delivery.wallet),
      authorized: delivery.authorized.map(modelBinding),
      requests: [...world.requests],
      attempts: delivery.attempts.map((entry) => ({
        ...entry,
        binding: modelBinding(entry.binding),
        tx: modelTx(entry.tx),
      })),
      inspections: [],
      receipt,
    },
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    ordinaryFixture.clearReceipts();
    bountyFixture.clearReceipts();
    sponsoredFixture.clearReceipts();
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

// spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"
function shortest(amount: Amount): Amount {
  let length = amount.length;
  while (length > 1 && amount[length - 1] === 0) length -= 1;
  return length === amount.length ? amount : amount.slice(0, length);
}

function shortestAmounts(state: Settlement): Settlement {
  const { payment, vault } = state;
  return {
    ...state,
    payment: {
      ...payment,
      gross: shortest(payment.gross),
      principal: shortest(payment.principal),
      fee: shortest(payment.fee),
      observedPrincipal: shortest(payment.observedPrincipal),
      observedFee: shortest(payment.observedFee),
    },
    vault: {
      ...vault,
      reservations: vault.reservations.map((reservation) => ({ ...reservation, amount: shortest(reservation.amount) })),
      settled: vault.settled.map((record) => ({ ...record, amount: shortest(record.amount) })),
      free: shortest(vault.free),
      reserved: shortest(vault.reserved),
      paid: shortest(vault.paid),
      refunded: shortest(vault.refunded),
      deposited: shortest(vault.deposited),
    },
  };
}

export const options: Options<Settlement> = {
  view: shortestAmounts,
  keys: ["composition"],
  walks: 8,
  steps: 14,
};
