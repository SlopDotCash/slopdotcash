// spec/fees/distributionFunding.md, "Each funding evaluation checks the distributor, the amount, the filings, the treasury balance and the gas, in order"; spec/fees/distributionFunding.md, "A live funding transfer is signed only by the Worker, one at a time, and counts only from its finalized receipt"; spec/fees/distributionFunding.md, "The mode is off, dry run or live; staging stays off and live needs the recorded binding and activation"
import { Cause, type Effect, Exit, type ManagedRuntime } from "effect";
import { keccak256 } from "viem";
import { sha256Hex } from "@repo/platform/crypto";
import { settableClock } from "@repo/platform/testing/clock";
import { fromAmount } from "@repo/settlement/kernels/amounts";
import type { Driver, Options } from "../../gen/fees__distributionFunding.conformance.ts";
import type { Binding } from "../../gen/fees__distributionFilings.ts";
import type { DistributorView, Event, Funding, FundingRequest } from "../../gen/fees__distributionFunding.ts";
import type { Environment } from "../../gen/fees__runtime.ts";
import { type Party, admitDistribution } from "../../src/buybackDistribution/config.vibe";
import { fundingSends, journalFunding, loseFunding, recordDecision, settleFunding } from "../../src/buybackDistribution/funding.vibe";
import type { FeeVars } from "../../src/runtime/networks.vibe";
import { type JournalDatabase, gweiSigned, hex, journalDatabase, journalRuntime } from "../support/journal.ts";

const runId = "distribution-funding-conformance";
const parties: ReadonlyArray<Party> = ["ReleaseWorkflow", "Owner", "Worker"];
const modeText = { Off: "off", DryRun: "dry_run", Live: "live" } as const;
const gwei = 1_000_000_000n;
const reservedUnits = 50_000;
const native = { perTransaction: 200_000n * gwei, perDay: 2_000_000n * gwei, additionalFeeReserve: 0n };
const clock = settableClock(Date.UTC(2027, 0, 5));
type Runtime = ReturnType<typeof journalRuntime>;
type Shell<A> = Effect.Effect<A, unknown, ManagedRuntime.ManagedRuntime.Services<Runtime>>;

interface World {
  readonly opened: JournalDatabase;
  readonly runtime: Runtime;
  dirty: boolean;
  vars: FeeVars;
  environment: Environment;
  trees: number;
}

let opened = 0;
let world: World | undefined;
const addresses = new Map<string, string>();
const names = new Map<string, string>();

const live = () => {
  if (world === undefined) throw new Error("the distribution funding driver was not reset");
  return world;
};

const run = <A>(program: Shell<A>) => live().runtime.runPromise(program);

async function attempt<A>(program: Shell<A>): Promise<{ readonly accepted: A } | "refused"> {
  const exit = await live().runtime.runPromiseExit(program);
  if (Exit.isSuccess(exit)) return { accepted: exit.value };
  const error = Cause.squash(exit.cause);
  if (typeof error === "object" && error !== null && "_tag" in error && (error._tag === "Rejected" || error._tag === "ConfigInvalid")) return "refused";
  throw error;
}

function named(name: string, width: 40 | 64): string {
  if (name === "") return "";
  if (/^0x[0-9a-fA-F]{40}$/u.test(name)) {
    const lower = name.toLowerCase();
    names.set(lower, name);
    return lower;
  }
  const key = `${width}:${name}`;
  const known = addresses.get(key);
  if (known !== undefined) return known;
  const made = `0x${hex(0xd15 * 0x10000 + addresses.size + 1, width)}`;
  addresses.set(key, made);
  names.set(made, name);
  return made;
}

const nameOf = (text: string) => names.get(text) ?? text;

function decimalsOf(unit: readonly number[]): number {
  const text = fromAmount([...unit]).toString();
  if (!/^10*$/u.test(text)) throw new Error(`the token unit ${text} is not a power of ten`);
  return text.length - 1;
}

function bindingText(binding: Binding): string {
  return JSON.stringify({
    distributor: named(binding.distributor, 40),
    network: binding.network === "RobinhoodMainnet" ? "robinhood-mainnet" : "robinhood-testnet",
    deployBlock: binding.deployBlock,
    codeHash: named(binding.codeHash, 64),
    codeHashBlock: binding.codeHashBlock,
    token: named(binding.token, 40),
    tokenDecimals: decimalsOf(binding.tokenUnit),
    owner: named(binding.owner, 40),
    poster: named(binding.poster, 40),
    feeWallet: named(binding.feeWallet, 40),
    referralPoster: named(binding.referralPoster, 40),
    attester: named(binding.attester, 40),
  });
}

function shellRequest(request: FundingRequest): FundingRequest {
  const view: DistributorView = request.view;
  return { ...request, view: { ...view, address: named(view.address, 40), codeHash: named(view.codeHash, 64), token: named(view.token, 40), owner: named(view.owner, 40), poster: named(view.poster, 40) } };
}

const admitted = async () => (await run(admitDistribution(live().vars, live().environment))).distribution;

async function seedTrees(root: number) {
  const state = live();
  while (state.trees < root) {
    state.trees += 1;
    await state.opened.db
      .prepare("INSERT INTO slop_distribution_trees (id, period, live, network, merkle_root, total_base, entries, digest, finalized_block, body, body_sha256, built_at) VALUES (?, '2026-12', 0, 'robinhood-testnet', ?, '0', '[]', ?, 1, '{}', ?, ?)")
      .bind(state.trees, `0x${hex(state.trees, 64)}`, hex(state.trees, 64), hex(state.trees, 64), new Date(clock.now()).toISOString())
      .run();
  }
}

async function signed() {
  const nonce = (await run(fundingSends())).length;
  const bytes = await gweiSigned(opened, 46630, nonce, reservedUnits);
  return { txId: keccak256(bytes.rawTx), rawTx: bytes.rawTx, nonce, maximumWei: (BigInt(reservedUnits) * gwei).toString(), intentHash: bytes.intentHash, limits: native };
}

async function changed(event: Event): Promise<{ readonly owner: Party; readonly vars?: FeeVars; readonly environment?: Environment }> {
  const vars = live().vars;
  switch (event.type) {
    case "recordBinding":
      return { owner: "Owner", vars: { ...vars, SLOP_DISTRIBUTION_BINDING: bindingText(event.binding) } };
    case "recordWatcher":
      return { owner: "Owner", vars: { ...vars, SLOP_DISTRIBUTION_WATCHER_EVIDENCE: JSON.stringify({ operator: named(event.operator, 40), host: "ScheduledWorkflow", holdsSigningKey: false, heartbeatBlock: 1 }) } };
    case "recordActivation":
      return { owner: "Owner", vars: { ...vars, SLOP_DISTRIBUTION_ACTIVATION_EVIDENCE: JSON.stringify({ change: "https://github.com/SlopDotCash/slopdotcash/pull/4825", bindingSha256: await run(sha256Hex(vars.SLOP_DISTRIBUTION_BINDING ?? "")) }) } };
    case "setMode":
      return { owner: "Owner", vars: { ...vars, SLOP_DISTRIBUTION_MODE: modeText[event.mode] } };
    case "selectStaging":
      return { owner: "ReleaseWorkflow", environment: "Staging" };
    default:
      throw new Error(`${event.type} is not a configuration change`);
  }
}

async function configured(event: Event, by: Party) {
  const state = live();
  const change = await changed(event);
  if (by !== change.owner) return "refused" as const;
  const vars = change.vars ?? state.vars;
  const environment = change.environment ?? state.environment;
  const verdict = await attempt(admitDistribution(vars, environment));
  if (verdict === "refused" || verdict.accepted.changes === 0) return "refused" as const;
  state.vars = vars;
  state.environment = environment;
  state.dirty = true;
  return "accepted" as const;
}

async function worked(event: Event, by: Party) {
  const state = live();
  const current = await admitted();
  state.dirty = true;
  clock.advance(1_000);
  switch (event.type) {
    case "decideFunding": {
      const verdict = await attempt(recordDecision(current.funding, shellRequest(event.request), by));
      return verdict === "refused" ? verdict : "accepted";
    }
    case "fund": {
      if (event.request.root > 0) await seedTrees(event.request.root);
      const verdict = await attempt(journalFunding(current, shellRequest(event.request), await signed(), runId, by));
      return verdict === "refused" ? verdict : "accepted";
    }
    case "loseFunding": {
      const verdict = await attempt(loseFunding(current.funding, event.tx, "broadcast answer withheld from https://rpc.invalid/key-1", by));
      return verdict === "refused" ? verdict : "accepted";
    }
    case "settleFunding": {
      const journaled = (await run(fundingSends())).find((row) => row.tx === event.receipt.tx);
      const landing = { landedTxId: journaled?.tx_id ?? "", actualWei: 21_000n * gwei, blockHash: `0x${hex(event.receipt.tx, 64)}` };
      const verdict = await attempt(settleFunding(current.funding, event.receipt, landing, by));
      return verdict === "refused" ? verdict : "accepted";
    }
    default:
      throw new Error(`${event.type} is not a Worker event`);
  }
}

async function dispatch(event: Event, by: unknown) {
  const party = parties.find((candidate) => candidate === by);
  if (party === undefined) throw new TypeError(`unknown sender ${String(by)}`);
  switch (event.type) {
    case "decideFunding":
    case "fund":
    case "loseFunding":
    case "settleFunding":
      return worked(event, party);
    default:
      return configured(event, party);
  }
}

function shown(state: Funding): Funding {
  const binding = state.binding;
  return {
    ...state,
    binding: { ...binding, distributor: nameOf(binding.distributor), codeHash: nameOf(binding.codeHash), token: nameOf(binding.token), owner: nameOf(binding.owner), poster: nameOf(binding.poster), feeWallet: nameOf(binding.feeWallet), referralPoster: nameOf(binding.referralPoster), attester: nameOf(binding.attester) },
  };
}

async function fresh(): Promise<Pick<World, "opened" | "runtime">> {
  opened += 1;
  await world?.runtime.dispose();
  await world?.opened[Symbol.asyncDispose]();
  const database = await journalDatabase(`distribution-funding-conformance-${opened}`);
  await database.db.prepare("INSERT INTO fee_converter_locks (network, run_id, expires_at) VALUES ('robinhood', ?, '2099-01-01T00:00:00.000Z')").bind(runId).run();
  return { opened: database, runtime: journalRuntime(database.db, clock) };
}

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    clock.set(Date.UTC(2027, 0, 5));
    const reused = world !== undefined && !world.dirty ? { opened: world.opened, runtime: world.runtime } : await fresh();
    world = { ...reused, dirty: false, vars: { SLOP_DISTRIBUTION_MODE: "off" }, environment: "Production", trees: 0 };
  },
  dispatch: (_key, event, by) => dispatch(event, by),
  observe: async () => shown((await admitted()).funding),
  [Symbol.asyncDispose]: async () => {
    await world?.runtime.dispose();
    await world?.opened[Symbol.asyncDispose]();
  },
};

export const options: Options = { keys: ["funding"], walks: 4, steps: 10 };
