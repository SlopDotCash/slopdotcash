// spec/settlement/slopDistribution.md, "The mode is off, dry run or live, and live is the referral program's Posting"; spec/settlement/slopDistribution.md, "The independent watcher runs apart from every key holder"; spec/settlement/slopDistribution.md, "The Worker files each closed month once; the owner alone files a correction, which never lowers an account below what it claimed"; spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"; spec/settlement/slopDistribution.md, "The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open"; spec/settlement/slopDistribution.md, "A member claims from the pinned wallet at once; the owner voids only before the first claim, and a correction feeds the next tree"
import { Cause, type Effect, Exit, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { WalletsLive } from "@repo/backend/ports";
import type { D1Database } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/settlement__slopDistribution.conformance.ts";
import type { Binding, Filed, Filings } from "../../gen/fees__distributionFilings.ts";
import type { Funding } from "../../gen/fees__distributionFunding.ts";
import type { RootEntry } from "../../gen/settlement__referralAccrual.ts";
import type { Distributor } from "../../gen/settlement__referralDistributor.ts";
import type { Publication, Root } from "../../gen/settlement__referralPublication.ts";
import type { Event, Pin, Program, Tree, WalletEvidence, Watcher } from "../../gen/settlement__slopDistribution.ts";
import { fromAmount, toAmount } from "../../src/kernels/amounts.ts";
import { formatPeriod, isPeriod } from "../../src/kernels/calendar.ts";
import { dayText } from "../../src/referrals/publication.vibe";
import { decodeBinding, decodeWatcher } from "../../src/slopDistribution/binding.vibe";
import { recordClose } from "../../src/slopDistribution/filings.vibe";
import { journalEvent, prepareInSession } from "../../src/slopDistribution/poster.vibe";
import { recordClaimSnapshot, recordDistributionClaims } from "../../src/slopDistribution/posting.vibe";
import { type ControlEvent, type DistributionSession, type ProgramEvidence, type StoredProgram, applyInSession, commitSession, correctDistributionMonth, fileDistributionMonth, openProgram, recordControl, sessionOf, stepProgram } from "../../src/slopDistribution/program.vibe";
import { buildDistributionTree, recordFinalizedHead } from "../../src/slopDistribution/trees.vibe";
import { journalSend, loseSend, openSends, settleSend } from "../support/distributionFunding.ts";

const SLOTS = 64;
const DAY_MILLIS = 86_400_000;
const refusals = new Set(["Rejected", "ConfigInvalid", "DistributionRefused", "PostingRefused", "DistributorMismatch"]);
const mf = startWorker({ d1: Object.fromEntries(Array.from({ length: SLOTS }, (_, slot) => [`DISTRIBUTION_${slot}`, `slop-distribution-conformance-${slot}`])) });
const clock = settableClock(1);
const runtimeOver = (db: D1Database) => {
  const storage = d1(db);
  return ManagedRuntime.make(Layer.mergeAll(storage, webCrypto, clock.layer, Layer.provide(WalletsLive, storage), FetchHttpClient.layer));
};
type Runtime = ReturnType<typeof runtimeOver>;
type Shell<A> = Effect.Effect<A, unknown, ManagedRuntime.ManagedRuntime.Services<Runtime>>;

interface Registered {
  readonly claim: string;
  readonly wallet: string;
}

interface ChainWorld {
  readonly claimed: Map<string, string>;
  readonly claimedEpochs: Set<number>;
  readonly epochs: Map<number, boolean>;
  readonly rootEpochs: Map<number, number>;
}

interface World {
  readonly db: D1Database;
  readonly runtime: Runtime;
  dirty: boolean;
  session: DistributionSession | undefined;
  refreshes: number;
  claims: number;
  registered: Map<number, Registered>;
  chain: ChainWorld;
}

const emptyChain = (): ChainWorld => ({ claimed: new Map(), claimedEpochs: new Set(), epochs: new Map(), rootEpochs: new Map() });

let slot = -1;
let world: World | undefined;
const names = new Map<string, string>();
const hexes = new Map<string, string>();

const live = () => {
  if (world === undefined) throw new Error("the SLOP distribution driver was not reset");
  return world;
};

const run = <A>(program: Shell<A>) => live().runtime.runPromise(program);

async function attempt<A>(program: Shell<A>): Promise<{ readonly accepted: A } | "refused"> {
  const exit = await live().runtime.runPromiseExit(program);
  if (Exit.isSuccess(exit)) return { accepted: exit.value };
  const error = Cause.squash(exit.cause);
  const tag = typeof error === "object" && error !== null && "_tag" in error ? error._tag : undefined;
  if (typeof tag === "string" && refusals.has(tag)) return "refused";
  throw error;
}

function hexOf(name: string, width: number) {
  if (name === "") return "";
  if (new RegExp(`^0x[0-9a-fA-F]{${width}}$`, "u").test(name)) {
    const lower = name.toLowerCase();
    if (lower !== name) names.set(lower, name);
    return lower;
  }
  const key = `${width}:${name}`;
  const known = hexes.get(key);
  if (known !== undefined) return known;
  const made = `0x${(hexes.size + 1).toString(16).padStart(width, "0")}`;
  hexes.set(key, made);
  names.set(made, name);
  return made;
}

function digestOf(name: string) {
  if (name === "") return "";
  const made = hexOf(name, 64).slice(2);
  names.set(made, name);
  return made;
}

const address = (name: string) => hexOf(name, 40);
const nameOf = (text: string) => names.get(text) ?? text;

function decimalsOf(unit: bigint) {
  let decimals = 0;
  let rest = unit;
  while (rest > 1n && rest % 10n === 0n) {
    rest /= 10n;
    decimals += 1;
  }
  return rest === 1n ? decimals : -1;
}

const bindingRecord = (binding: Binding) => JSON.stringify({
  distributor: address(binding.distributor),
  network: binding.network === "RobinhoodMainnet" ? "robinhood-mainnet" : "robinhood-testnet",
  deployBlock: binding.deployBlock,
  codeHash: hexOf(binding.codeHash, 64),
  codeHashBlock: binding.codeHashBlock,
  token: address(binding.token),
  tokenDecimals: decimalsOf(fromAmount(binding.tokenUnit)),
  owner: address(binding.owner),
  poster: address(binding.poster),
  feeWallet: address(binding.feeWallet),
  referralPoster: address(binding.referralPoster),
  attester: address(binding.attester),
});

const watcherRecord = (watcher: Watcher) => JSON.stringify({ operator: address(watcher.operator), host: watcher.host, holdsSigningKey: watcher.holdsSigningKey, heartbeatBlock: watcher.heartbeatBlock });

const bindingView = (binding: Binding): Binding => ({
  ...binding,
  distributor: nameOf(binding.distributor),
  codeHash: nameOf(binding.codeHash),
  token: nameOf(binding.token),
  owner: nameOf(binding.owner),
  poster: nameOf(binding.poster),
  feeWallet: nameOf(binding.feeWallet),
  referralPoster: nameOf(binding.referralPoster),
  attester: nameOf(binding.attester),
});

const entryTerms = (entry: RootEntry): RootEntry => ({ ...entry, wallet: address(entry.wallet) });
const rootHex = (name: string) => hexOf(name, 64);
const chainTerms = (chain: Distributor): Distributor => ({ ...chain, token: address(chain.token), owner: address(chain.owner), poster: address(chain.poster), epochs: chain.epochs.map((epoch) => ({ ...epoch, root: rootHex(epoch.root) })) });

const stored = () => run(openProgram() as Shell<StoredProgram>);

async function rebased(session: DistributionSession): Promise<DistributionSession | "refused"> {
  let next = sessionOf(await stored());
  for (const given of session.steps) {
    const verdict = await attempt(applyInSession(next, given) as Shell<DistributionSession>);
    if (verdict === "refused") return verdict;
    next = verdict.accepted;
  }
  return next;
}

async function reopen() {
  const state = live();
  if (state.session === undefined) return;
  const next = await rebased(state.session);
  if (next === "refused") throw new Error("the open distribution session no longer replays on the stored program");
  state.session = next;
}

async function current(): Promise<Program> {
  const { session } = live();
  return session === undefined ? (await stored()).program : session.program;
}

function nameStoredRoot(base: StoredProgram, name: string) {
  const tree = [...base.program.trees].reverse().find((candidate) => candidate.live);
  const root = tree === undefined ? undefined : base.roots.get(tree.id);
  if (root === undefined) return;
  names.set(root, name);
  hexes.set(`64:${name}`, root);
}

function shellTerms(event: Event): Event {
  switch (event.type) {
    case "finalize":
      return { ...event, rootReceipt: { ...event.rootReceipt, merkleRoot: rootHex(event.rootReceipt.merkleRoot), entries: event.rootReceipt.entries.map(entryTerms) } };
    default:
      return event;
  }
}

function evidenceFor(event: Event): ProgramEvidence {
  switch (event.type) {
    case "loseObservation":
      return { reason: "receipt not observed; nonce still free" };
    case "finalize":
      return { blockNumber: BigInt(event.rootReceipt.height), settledDay: dayText(event.rootReceipt.settledDay) };
    case "finalizeFailure":
      return { blockNumber: 1n, settledDay: dayText(event.settledDay) };
    case "acknowledgeVoid":
      return { note: "The operator recorded the correction for this void." };
    default:
      return {};
  }
}

async function realizeFunding(funding: Funding) {
  const { db } = live();
  const now = new Date(clock.now()).toISOString();
  const current = funding.current;
  const open = current.phase === "Submitted" || current.phase === "Unknown";
  for (const row of await openSends(db)) {
    if (open && row.tx === current.tx) continue;
    const settled = funding.sends.find((send) => send.tx === row.tx);
    const outcome = settled?.phase === "Finalized" ? { transferred: fromAmount(settled.amount) } : { reason: "the funding view no longer lists this transfer as open" };
    await settleSend(db, row.tx, outcome, now);
  }
  if (!open) return;
  const held = (await openSends(db)).find((row) => row.tx === current.tx);
  if (held === undefined) {
    if ((await db.prepare("SELECT id FROM slop_distribution_trees WHERE id = ?").bind(current.root).all()).results.length === 0) return;
    const txId = hexOf(`funding-${current.tx}`, 64);
    await journalSend(db, { tx: current.tx, tree: current.root, amount: fromAmount(current.amount), feeWallet: address(funding.binding.feeWallet), distributor: address(funding.binding.distributor), nonce: current.tx, txId, rawTx: `0x02${current.tx.toString(16).padStart(16, "0")}`, gasId: `fgas_conformance_${current.tx}`, runId: "frun_conformance", maximumWei: 1n, intentHash: txId, now });
  }
  if (current.phase === "Unknown" && held?.phase !== "unknown") await loseSend(db, current.tx, "receipt not observed; nonce still free", now);
}

const accepted = (verdict: { readonly accepted: unknown } | "refused") => (verdict === "refused" ? "refused" as const : "accepted" as const);

async function control(event: ControlEvent, by: string) {
  switch (event.type) {
    case "recordBinding": {
      const text = bindingRecord(event.binding);
      const decoded = await attempt(decodeBinding(text) as Shell<{ readonly binding: Binding } | undefined>);
      if (decoded === "refused" || decoded.accepted === undefined) return "refused" as const;
      return accepted(await attempt(recordControl({ event: { type: "recordBinding", binding: decoded.accepted.binding }, by, text }) as Shell<Program>));
    }
    case "startWatcher": {
      const text = watcherRecord(event.watcher);
      const decoded = await attempt(decodeWatcher(text) as Shell<Watcher | undefined>);
      if (decoded === "refused" || decoded.accepted === undefined) return "refused" as const;
      return accepted(await attempt(recordControl({ event: { type: "startWatcher", watcher: decoded.accepted }, by, text }) as Shell<Program>));
    }
    case "recordActivation":
      return accepted(await attempt(recordControl({ event, by, text: JSON.stringify({ change: "https://github.com/SlopDotCash/slopdotcash/pull/4825" }) }) as Shell<Program>));
    default:
      return accepted(await attempt(recordControl({ event, by }) as Shell<Program>));
  }
}

async function register(wallet: WalletEvidence) {
  const state = live();
  const { db } = state;
  const known = state.registered.get(wallet.actor);
  const registryAddress = address(wallet.wallet);
  if (known !== undefined && (known.wallet === registryAddress || !wallet.payable)) return;
  const now = new Date(clock.now()).toISOString();
  state.claims += 1;
  const claim = `claim-${state.claims}`;
  const actor = String(wallet.actor);
  const digest = `${state.claims.toString(16).padStart(64, "0")}`;
  const writes = [
    db.prepare("INSERT INTO wallet_claims (id, github_user_id, github_login, wallet_address, source, issue_repository, issue_number, source_body_sha256, observed_at, record_sha256, supersedes_claim_id, created_at, chain) VALUES (?, ?, ?, ?, 'd1_registry', NULL, NULL, ?, ?, ?, ?, ?, 'robinhood')").bind(claim, actor, `member-${actor}`, registryAddress, digest, now, digest, known?.claim ?? null, now),
  ];
  if (wallet.payable) {
    writes.push(
      db.prepare("INSERT INTO payment_wallet_challenges (id, claim_id, github_user_id, message, expires_at, consumed_at) VALUES (?, ?, ?, 'conformance', '2099-01-01T00:00:00.000Z', ?)").bind(`challenge-${claim}`, claim, actor, now),
      db.prepare("INSERT INTO payment_wallet_authorizations (claim_id, github_user_id, authorized_at, challenge_id, signature) VALUES (?, ?, ?, ?, 'conformance')").bind(claim, actor, now, `challenge-${claim}`),
    );
  }
  await db.batch(writes);
  state.registered.set(wallet.actor, { claim, wallet: registryAddress });
}

async function built(event: Extract<Event, { readonly type: "buildTree" }>, by: string) {
  const before = await stored();
  for (const wallet of event.wallets) {
    if (wallet.wallet === "" || wallet.actor <= 0 || wallet.finalizedBlock <= 0 || wallet.finalizedBlock > before.program.finalizedBlock) continue;
    await register(wallet);
  }
  const outcome = await attempt(buildDistributionTree(by, event.id) as Shell<{ readonly kind: string }>);
  if (outcome === "refused" || outcome.accepted.kind !== "built") return "refused" as const;
  const after = await current();
  const tree = after.trees.find((candidate) => candidate.id === event.id);
  if (tree !== undefined) names.set(tree.digest, event.digest);
  return "accepted" as const;
}

async function prepared(event: Extract<Event, { readonly type: "prepare" }>, by: string) {
  const state = live();
  await realizeFunding(event.funding);
  const base = state.session ?? sessionOf(await stored());
  if (event.rootVerified) nameStoredRoot(base.base, event.merkleRoot);
  const verdict = await attempt(prepareInSession(base, chainTerms(event.chain), address(event.signer), by) as Shell<{ readonly session: DistributionSession } | undefined>);
  if (verdict === "refused" || verdict.accepted === undefined) return "refused" as const;
  state.session = verdict.accepted.session;
  return "accepted" as const;
}

async function journaled(event: Extract<Event, { readonly type: "journal" }>, by: string) {
  const state = live();
  await realizeFunding(event.funding);
  const reopened = state.session === undefined ? undefined : await rebased(state.session);
  if (reopened === "refused") return reopened;
  const base = reopened ?? sessionOf(await stored());
  const journal = journalEvent(base.base, event.attempt, event.gas, chainTerms(event.chain), address(event.signer));
  const poster = address(event.signer);
  const signed = { id: `dpost_attempt_${event.attempt}`, runId: "drun_conformance", raw: `0x02${event.attempt.toString(16).padStart(16, "0")}`, txId: hexOf(`tx-${event.attempt}`, 64), nonce: event.attempt, poster };
  const verdict = await attempt(commitSession(base, [{ event: journal, by, evidence: { signed } }]) as Shell<Program>);
  if (verdict === "refused") return verdict;
  state.session = undefined;
  return "accepted" as const;
}

async function observedDay(event: Extract<Event, { readonly type: "observeDay" }>, by: string) {
  const before = (await stored()).program.publication.day;
  if (by === "worker") clock.set(Math.max(clock.now(), (event.day - 1) * DAY_MILLIS + 1));
  const after = (await stored()).program.publication.day;
  return after === event.day && after > before ? "accepted" as const : "refused" as const;
}

async function claimed(event: Extract<Event, { readonly type: "claim" }>, by: string) {
  const { chain } = live();
  const receipt = event.claimReceipt;
  const wallet = address(receipt.wallet);
  const observed = { ...Object.fromEntries(chain.claimed), [wallet]: fromAmount(receipt.cumulative).toString() };
  const verdict = await attempt(recordDistributionClaims(observed, receipt.height, by) as Shell<number>);
  if (verdict === "refused" || verdict.accepted === 0) return "refused" as const;
  chain.claimed.set(wallet, observed[wallet] ?? "0");
  const epoch = chain.rootEpochs.get(receipt.rootId);
  if (epoch !== undefined) chain.claimedEpochs.add(epoch);
  return "accepted" as const;
}

async function refreshedCache(event: Extract<Event, { readonly type: "refreshCache" }>, by: string) {
  const state = live();
  const { chain } = state;
  state.refreshes += 1;
  const body = JSON.stringify({
    block: { number: String(state.refreshes) },
    paused: event.paused,
    latestPaused: false,
    claimed: Object.fromEntries(chain.claimed),
    claimedEpochs: [...chain.claimedEpochs].sort((left, right) => left - right),
    epochs: [...chain.epochs].sort(([left], [right]) => left - right).map(([epoch, voided]) => ({ epoch, voided })),
  });
  return accepted(await attempt(recordClaimSnapshot(body, state.refreshes, by) as Shell<Program>));
}

async function step(event: Event, by: string) {
  const { chain } = live();
  const verdict = await attempt(stepProgram([{ event, by, evidence: evidenceFor(event) }]) as Shell<Program>);
  if (verdict === "refused") return verdict;
  if (event.type === "finalize") {
    chain.epochs.set(event.rootReceipt.epoch, false);
    chain.rootEpochs.set(event.rootReceipt.rootId, event.rootReceipt.epoch);
  }
  if (event.type === "voidRoot") {
    const epoch = chain.rootEpochs.get(event.rootId);
    if (epoch !== undefined) chain.epochs.set(epoch, true);
  }
  return "accepted" as const;
}

async function held(model: Extract<Event, { readonly type: "setPostingPaused" }>, sender: string, session: DistributionSession) {
  const verdict = await attempt(applyInSession(session, { event: model, by: sender }) as Shell<DistributionSession>);
  if (verdict === "refused") return verdict;
  live().session = verdict.accepted;
  return "accepted" as const;
}

async function discarded(model: Extract<Event, { readonly type: "discardPrepared" }>, sender: string, session: DistributionSession) {
  const verdict = await attempt(applyInSession(session, { event: model, by: sender }) as Shell<DistributionSession>);
  if (verdict === "refused") return verdict;
  const pauses = session.steps.filter((given) => given.event.type === "setPostingPaused");
  if (pauses.length > 0) await run(stepProgram(pauses) as Shell<Program>);
  live().session = undefined;
  return "accepted" as const;
}

async function send(model: Event, by: unknown) {
  const state = live();
  const sender = typeof by === "string" ? by : "";
  state.dirty = true;
  clock.advance(1);
  const { session } = state;
  if (session !== undefined && model.type === "setPostingPaused") return held(model, sender, session);
  if (session !== undefined && model.type === "discardPrepared") return discarded(model, sender, session);
  const verdict = await sent(model, sender);
  if (model.type !== "prepare" && model.type !== "journal") await reopen();
  return verdict;
}

async function sent(model: Event, sender: string) {
  switch (model.type) {
    case "selectStaging":
    case "setMode":
    case "recordBinding":
    case "startWatcher":
    case "recordActivation":
      return control(model, sender);
    case "fileMonth": {
      const { request } = model;
      if (isPeriod(request.period) && formatPeriod(request.period) >= "2026-12") await run(recordClose(request.period, fromAmount(request.share), 0n) as Shell<void>);
      return accepted(await attempt(fileDistributionMonth({ ...request, inputDigest: digestOf(request.inputDigest) }, sender) as Shell<Filed>));
    }
    case "correctMonth": {
      const { correction } = model;
      return accepted(await attempt(correctDistributionMonth({ period: correction.period, projects: correction.projects, inputDigest: digestOf(correction.inputDigest), filedAt: correction.filedAt }, sender, "r".repeat(correction.reasonLength), "1") as Shell<Filed>));
    }
    case "buildTree":
      return built(model, sender);
    case "observeFinalized":
      return accepted(await attempt(recordFinalizedHead(model.block, sender) as Shell<number>));
    case "prepare":
      return prepared(model, sender);
    case "journal":
      return journaled(model, sender);
    case "observeDay":
      return observedDay(model, sender);
    case "claim":
      return claimed(model, sender);
    case "refreshCache":
      return refreshedCache(model, sender);
    default:
      return step(shellTerms(model), sender);
  }
}

const filedView = (filed: Filed): Filed => ({ ...filed, inputDigest: nameOf(filed.inputDigest) });
const filingsView = (filings: Filings): Filings => ({ ...filings, filed: filings.filed.map(filedView), effective: filings.effective.map(filedView) });
const entryView = (entry: RootEntry): RootEntry => ({ ...entry, wallet: nameOf(entry.wallet) });
const pinView = (pin: Pin): Pin => ({ ...pin, wallet: nameOf(pin.wallet) });
const treeView = (tree: Tree): Tree => ({ ...tree, entries: tree.entries.map(entryView), digest: nameOf(tree.digest) });
const rootView = (root: Root): Root => ({ ...root, merkleRoot: nameOf(root.merkleRoot), entries: root.entries.map(entryView), sourceDigest: nameOf(root.sourceDigest) });
const publicationView = (publication: Publication): Publication => ({
  ...publication,
  prepared: rootView(publication.prepared),
  roots: publication.roots.map(rootView),
  pins: publication.pins.map((pin) => ({ ...pin, wallet: nameOf(pin.wallet) })),
  token: nameOf(publication.token),
});

function shown(program: Program): Program {
  return {
    ...program,
    binding: bindingView(program.binding),
    watcher: { ...program.watcher, operator: nameOf(program.watcher.operator) },
    filings: filingsView(program.filings),
    provisional: program.provisional.map(pinView),
    pins: program.pins.map(pinView),
    trees: program.trees.map(treeView),
    publication: publicationView(program.publication),
  };
}

const amountKeys = new Set(["amount", "share", "total", "placed", "placedBefore", "carry", "placedTotal", "latestShare", "tokenUnit", "cumulative", "transferred", "weight", "reserved"]);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, amountKeys.has(key) && Array.isArray(inner) && inner.every((limb) => typeof limb === "number") ? toAmount(fromAmount(inner)) : canonical(inner)]));
}

const view = (program: Program) => {
  const shownProgram = canonical(program) as Program;
  const { receipts: _receipts, prepared, ...publication } = shownProgram.publication;
  return { ...shownProgram, publication: { ...publication, prepared: publication.phase === "Idle" ? null : prepared } };
};

export const driver: Driver<ReturnType<typeof view>> & AsyncDisposable = {
  reset: async () => {
    clock.set(1);
    if (world !== undefined && !world.dirty) {
      world = { ...world, session: undefined, refreshes: 0, chain: emptyChain() };
      return;
    }
    slot += 1;
    if (slot >= SLOTS) throw new Error(`the SLOP distribution driver has only ${SLOTS} fresh databases`);
    const binding = `DISTRIBUTION_${slot}`;
    const failed = (await migrate(mf, binding, migrationsDir)).find((applied) => applied.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
    await world?.runtime.dispose();
    const db = await database(mf, binding);
    world = { db, runtime: runtimeOver(db), dirty: false, session: undefined, refreshes: 0, claims: 0, registered: new Map(), chain: emptyChain() };
  },
  dispatch: (_key, event, by) => send(event, by),
  observe: async () => view(shown(await current())),
  [Symbol.asyncDispose]: async () => {
    await world?.runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options<ReturnType<typeof view>> = { keys: ["distribution"], walks: 0, view };
