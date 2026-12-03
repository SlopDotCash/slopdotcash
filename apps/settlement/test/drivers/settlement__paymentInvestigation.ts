// spec/settlement/paymentInvestigation.md, "A matching finalized payout is paid if its destination is authorized, otherwise held for investigation"; spec/settlement/paymentInvestigation.md, "A later authorization of the same destination clears the hold as paid"; spec/settlement/paymentInvestigation.md, "Only the role the platform owner's decision names confirms misuse"
import { Cause, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/settlement__paymentInvestigation.conformance.ts";
import type { Event, Investigation, PaidEvent, ResolutionDecision, Resolver, WalletAuthorization } from "../../gen/settlement__paymentInvestigation.ts";
import type { Bytes32, EvmAddress } from "../../src/chain/evm/abi.ts";
import { acknowledgeStored, indexPaymentEvent, obligationState, reindexHeld } from "../../src/payments/ledger.vibe";
import { EvidenceRefused } from "../../src/payments/terms.vibe";
import { fromAmount } from "../../src/kernels/amounts.ts";
import { createEvmFixture, hexAddress, hexHash, insertWalletAuthorization, paymentPorts, seedVaultSnapshot } from "../support/payments/rpc.ts";

type Outcome = "accepted" | "refused";

const PROJECT = "investigation-conformance";
const NETWORK = "base-mainnet" as const;
const MODEL_NETWORK = "base";
const CHAIN = "base" as const;
const OBLIGATION = "o1";
const VAULT_NAME = "vault";
const ACTOR = 7;
const GROSS = 100n;
const FEE = 2n;
const SOURCE_DIGEST = hexHash("source:investigation:o1");
const RESERVE_TX = hexHash("reserve:investigation:o1");
const VAULT = hexAddress("vault:investigation");
const ASSET = hexAddress("asset:investigation");
const EPOCH = Date.UTC(2031, 0, 1);
const AT = new Date(EPOCH).toISOString();

const NO_EVENT: PaidEvent = {
  obligation: "",
  vault: "",
  network: "",
  actor: 0,
  transaction: "",
  index: -1,
  destination: "",
  gross: [0],
  fee: [0],
  net: [0],
  block: 0,
};

const RESOLVER_ROLES: Readonly<Record<Resolver, string>> = {
  NoResolver: "",
  PlatformOwnerResolves: "platform-owner",
  ModeratorResolves: "moderator",
  AdministratorResolves: "administrator",
};

const clock = settableClock(EPOCH);
const rpc = createEvmFixture({
  projectId: PROJECT,
  network: NETWORK,
  chain: CHAIN,
  chainId: 8453n,
  scope: "Ordinary",
  vault: VAULT,
  asset: ASSET,
  decimals: 6,
});

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const runtime = ManagedRuntime.make(Layer.provideMerge(
  paymentPorts(),
  Layer.mergeAll(d1(db), webCrypto, clock.layer, outboundVia(rpc.fetcher)),
));

const obligationToReal = new Map<string, Bytes32>();
const realToObligation = new Map<string, string>();
const addressToReal = new Map<string, EvmAddress>();
const realToAddress = new Map<string, string>();
const txToReal = new Map<string, Bytes32>();
const realToTx = new Map<string, string>();

function realObligation(model: string): Bytes32 {
  const known = obligationToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`obligation:${model}`);
  obligationToReal.set(model, created);
  realToObligation.set(created, model);
  return created;
}

function realAddress(model: string): EvmAddress {
  const known = addressToReal.get(model);
  if (known !== undefined) return known;
  const created = hexAddress(`address:${model}`);
  addressToReal.set(model, created);
  realToAddress.set(created, model);
  return created;
}

function realTx(model: string): Bytes32 {
  const known = txToReal.get(model);
  if (known !== undefined) return known;
  const created = hexHash(`tx:${model}`);
  txToReal.set(model, created);
  realToTx.set(created, model);
  return created;
}

const modelObligation = (real: string) => realToObligation.get(real) ?? real;
const modelAddress = (real: string) => realToAddress.get(real.toLowerCase()) ?? real;
const modelTx = (real: string) => realToTx.get(real.toLowerCase()) ?? real;
const modelNetwork = (real: string) => real === NETWORK ? MODEL_NETWORK : real;
const modelVault = (real: string) => real.toLowerCase() === VAULT ? VAULT_NAME : real;

const PRIMARY_OBLIGATION = realObligation(OBLIGATION);

interface World {
  decision: ResolutionDecision;
  resolvedBy: string;
  misuseConfirmed: boolean;
  replays: number;
  lastClaim: Map<string, string>;
}

const fresh = (): World => ({
  decision: { resolver: "NoResolver", resumesIndexing: false },
  resolvedBy: "",
  misuseConfirmed: false,
  replays: 0,
  lastClaim: new Map(),
});

let world = fresh();

async function seed(resetDb: boolean) {
  if (resetDb) memory.reset();
  rpc.clearReceipts();
  world = fresh();
  await seedVaultSnapshot(db, rpc.deployment, rpc.asset, AT);
  rpc.addCommitted({
    txHash: RESERVE_TX,
    blockNumber: 1n,
    logIndex: 0,
    obligationId: PRIMARY_OBLIGATION,
    actor: BigInt(ACTOR),
    gross: GROSS,
    fee: FEE,
    sourceDigest: SOURCE_DIGEST,
  });
  await runtime.runPromise(indexPaymentEvent(rpc.deployment, {
    kind: "reserved",
    transactionId: RESERVE_TX,
    eventIndex: 0,
    obligationId: PRIMARY_OBLIGATION,
  }));
}

await seed(false);

async function readWallets(): Promise<WalletAuthorization[]> {
  const found = await db.prepare("SELECT w.github_user_id, w.chain, w.wallet_address, w.id FROM wallet_claims w JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id ORDER BY a.rowid").all();
  return found.results.map((row) => ({
    actor: Number(row.github_user_id),
    network: String(row.chain),
    address: modelAddress(String(row.wallet_address)),
    claim: String(row.id),
  }));
}

function modelPayout(payout: PaidEvent): PaidEvent {
  if (payout.transaction === "") return NO_EVENT;
  return {
    obligation: modelObligation(payout.obligation),
    vault: modelVault(payout.vault),
    network: modelNetwork(payout.network),
    actor: payout.actor,
    transaction: modelTx(payout.transaction),
    index: payout.index,
    destination: modelAddress(payout.destination),
    gross: payout.gross,
    fee: payout.fee,
    net: payout.net,
    block: payout.block,
  };
}

function samePayout(left: PaidEvent, right: PaidEvent): boolean {
  return left.obligation === right.obligation
    && left.vault === right.vault
    && left.network === right.network
    && left.actor === right.actor
    && left.transaction === right.transaction
    && left.index === right.index
    && left.destination === right.destination
    && fromAmount(left.gross) === fromAmount(right.gross)
    && fromAmount(left.fee) === fromAmount(right.fee)
    && fromAmount(left.net) === fromAmount(right.net)
    && left.block === right.block;
}

async function loadCurrent() {
  const loaded = await runtime.runPromise(obligationState(rpc.deployment, PRIMARY_OBLIGATION));
  if (loaded === undefined) throw new Error("seeded obligation missing from D1");
  return loaded.investigation;
}

async function dispatched(event: Event, by: string): Promise<Outcome> {
  if (event.type === "recordWallet") {
    const { actor, network, address, claim } = event.wallet;
    if (actor <= 0 || address === "" || claim === "") return "refused";
    const exists = await db.prepare("SELECT 1 FROM wallet_claims WHERE id = ?").bind(claim).all();
    if (exists.results.length > 0) return "refused";
    const key = `${actor}:${network}`;
    await insertWalletAuthorization(db, {
      claimId: claim,
      githubUserId: String(actor),
      chain: network,
      address: realAddress(address),
      digest: hexHash(`digest:${claim}`).slice(2),
      supersedes: world.lastClaim.get(key) ?? null,
      at: AT,
    });
    world.lastClaim.set(key, claim);
    return "accepted";
  }

  if (event.type === "recordDecision") {
    if (world.decision.resolver !== "NoResolver" || event.decision.resolver === "NoResolver" || by !== "platform-owner") return "refused";
    world.decision = event.decision;
    return "accepted";
  }

  const current = await loadCurrent();

  if (event.type === "confirmMisuse") {
    if (world.misuseConfirmed || current.phase !== "Investigating") return "refused";
    if (world.decision.resolver === "NoResolver" || by !== RESOLVER_ROLES[world.decision.resolver]) return "refused";
    const destinationAuthorized = current.wallets.some((wallet) => wallet.address === current.payout.destination);
    if (destinationAuthorized) return "refused";
    world.misuseConfirmed = true;
    world.resolvedBy = by;
    return "accepted";
  }

  if (event.type === "reindex") {
    if (world.misuseConfirmed || current.phase !== "Investigating") return "refused";
    const outcomes = await runtime.runPromise(reindexHeld(rpc.deployment));
    return outcomes.some((entry) => entry.kind === "Recorded") ? "accepted" : "refused";
  }

  if (event.type === "replay") {
    if (current.phase === "Reserved") return "refused";
    const stored = modelPayout(current.payout);
    if (!samePayout(stored, event.payout)) return "refused";
    const destinationAuthorized = current.wallets.some((wallet) => wallet.address === current.payout.destination);
    if (current.phase === "Paid" || (!world.misuseConfirmed && !destinationAuthorized)) {
      const ack = await runtime.runPromise(acknowledgeStored(rpc.deployment, {
        kind: "paid",
        transactionId: realTx(event.payout.transaction),
        eventIndex: event.payout.index,
        obligationId: realObligation(event.payout.obligation),
      }));
      if (ack === undefined) return "refused";
    }
    world.replays += 1;
    return "accepted";
  }

  if (world.misuseConfirmed || current.phase !== "Reserved") return "refused";
  const { payout } = event;
  if (
    payout.obligation !== OBLIGATION
    || payout.vault !== VAULT_NAME
    || payout.network !== MODEL_NETWORK
    || payout.actor <= 0
    || payout.transaction === ""
    || payout.index < 0
    || payout.block <= 0
    || payout.destination === ""
  ) return "refused";

  const txHash = realTx(payout.transaction);
  rpc.addPaid({
    txHash,
    blockNumber: BigInt(payout.block),
    logIndex: payout.index,
    obligationId: realObligation(payout.obligation),
    actor: BigInt(payout.actor),
    destination: realAddress(payout.destination),
    gross: fromAmount(payout.gross),
    net: fromAmount(payout.net),
    fee: fromAmount(payout.fee),
  });

  const exit = await runtime.runPromiseExit(indexPaymentEvent(rpc.deployment, {
    kind: "paid",
    transactionId: txHash,
    eventIndex: payout.index,
    obligationId: realObligation(payout.obligation),
  }));
  if (Exit.isFailure(exit)) {
    const error = Cause.squash(exit.cause);
    if (error instanceof EvidenceRefused) return "refused";
    throw error;
  }
  return exit.value.kind === "Recorded" || exit.value.kind === "Held" ? "accepted" : "refused";
}

async function observed(): Promise<Investigation> {
  const current = await loadCurrent();
  const phase = world.misuseConfirmed ? "MisuseConfirmed" : current.phase;
  return {
    phase,
    terms: {
      obligation: modelObligation(current.terms.obligation),
      vault: modelVault(current.terms.vault),
      network: modelNetwork(current.terms.network),
      actor: current.terms.actor,
      gross: current.terms.gross,
      fee: current.terms.fee,
    },
    wallets: await readWallets(),
    payout: modelPayout(current.payout),
    decision: world.decision,
    resolvedBy: world.resolvedBy,
    cursorHeld: phase === "Investigating" || (phase === "MisuseConfirmed" && !world.decision.resumesIndexing),
    replays: world.replays,
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => seed(true),
  dispatch: (_key, event: Event, by) => dispatched(event, typeof by === "string" ? by : ""),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = {
  keys: ["investigation"],
  walks: 8,
  steps: 14,
};
