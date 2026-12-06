// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"; spec/security/fixPools.md, "Opening and monthly rollovers require fresh finalized vault funds from the funding observer"; spec/security/fixPools.md, "Known vulnerabilities register privately and accept at most one independent fix within budget"; spec/security/fixPools.md, "Shipping precedes disclosure, finalized payouts settle once, and undisclosed findings never declassify"
import { Cause, type Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/security__fixPools.conformance.ts";
import type { Event, FeeMode, FindingVisibility, FixProgramme, FixSlot, FixStage, FundingSnapshot, PoolStatus, ProgrammeKind } from "../../gen/security__fixPools.ts";
import {
  FixPoolRefused,
  acceptVulnerabilityFix,
  closeFixProgramme,
  configureFixProgramme,
  discloseVulnerabilityFinding,
  observeFixProgrammeFunding,
  openContinuousMonth,
  openFixProgramme,
  pauseFixProgramme,
  readPrivateVulnerability,
  readPublicFixProgramme,
  recordEarlierFixProgramme,
  registerKnownVulnerability,
  rejectVulnerabilityFix,
  settleVulnerabilityPayout,
  shipVulnerabilityFix,
  submitVulnerabilityFix,
} from "../../src/fixPools/store.vibe";
import {
  feeModeToText,
  kindToText,
  limbsToMinor,
  minorToLimbs,
  textToFeeMode,
  textToKind,
  textToStage,
  textToStatus,
  textToVisibility,
} from "../../src/fixPools/types.ts";

type Outcome = "accepted" | "refused";

interface SlotView {
  readonly findingDigest: number;
  readonly fixedAward: ReadonlyArray<number>;
  readonly stage: FixStage;
  readonly visibility: FindingVisibility;
  readonly fixAuthor: number;
  readonly submittedDigest: number;
  readonly acceptedDigest: number;
  readonly acceptedMonth: number;
  readonly settledReceipt: number;
}

interface View {
  readonly project: string;
  readonly kind: ProgrammeKind;
  readonly status: PoolStatus;
  readonly feeOnTop: boolean;
  readonly feeMode: FeeMode;
  readonly asset: string;
  readonly poolBudget: ReadonlyArray<number>;
  readonly defaultAward: ReadonlyArray<number>;
  readonly monthlyBudget: ReadonlyArray<number>;
  readonly monthlyPrice: ReadonlyArray<number>;
  readonly activeMonth: number;
  readonly monthSpend: ReadonlyArray<number>;
  readonly monthsRecorded: ReadonlyArray<number>;
  readonly committed: ReadonlyArray<number>;
  readonly openReserved: ReadonlyArray<number>;
  readonly funds: FundingSnapshot;
  readonly clockMs: number;
  readonly revision: number;
  readonly sponsor: number;
  readonly reviewers: ReadonlyArray<number>;
  readonly first: SlotView;
  readonly second: SlotView;
}

const programmeId = "sfp_conformance_01";
const sponsorId = 10;
const earlierRecord = -2;
const reviewers = [20, 21];
const clock = settableClock(3);
const memory = openMemoryD1(readMigrations());
const db = memory.database;
const driverLayer = Layer.mergeAll(d1(db), clock.layer, webCrypto);
const runtime = ManagedRuntime.make(driverLayer);

interface World {
  configured: boolean;
  feeOnTop: boolean;
  clockMs: number;
  seq: number;
  findingDigests: Map<number, number>;
  patchHexToId: Map<string, number>;
  receiptTextToId: Map<string, number>;
}

const fresh = (): World => ({
  configured: false,
  feeOnTop: true,
  clockMs: 3,
  seq: 0,
  findingDigests: new Map(),
  patchHexToId: new Map(),
  receiptTextToId: new Map(),
});

let world = fresh();

const emptySlotView: SlotView = {
  findingDigest: 0,
  fixedAward: [0],
  stage: "SlotEmpty",
  visibility: "Private",
  fixAuthor: 0,
  submittedDigest: 0,
  acceptedDigest: 0,
  acceptedMonth: 0,
  settledReceipt: 0,
};

function canonicalLimbs(limbs: ReadonlyArray<number>): number[] {
  return minorToLimbs(limbsToMinor(limbs));
}

function validLimbs(limbs: ReadonlyArray<number>): boolean {
  return limbs.length > 0 && limbs.every((limb) => Number.isSafeInteger(limb) && limb >= 0 && limb <= 999);
}

function slotViewOf(slot: FixSlot): SlotView {
  return {
    findingDigest: slot.findingDigest,
    fixedAward: canonicalLimbs(slot.fixedAward),
    stage: slot.stage,
    visibility: slot.visibility,
    fixAuthor: slot.fixAuthor,
    submittedDigest: slot.submittedDigest,
    acceptedDigest: slot.acceptedDigest,
    acceptedMonth: slot.acceptedMonth,
    settledReceipt: slot.settledReceipt,
  };
}

function viewOf(state: FixProgramme): View {
  return {
    project: state.project,
    kind: state.kind,
    status: state.status,
    feeOnTop: state.feeOnTop,
    feeMode: state.feeMode,
    asset: state.asset,
    poolBudget: canonicalLimbs(state.poolBudget),
    defaultAward: canonicalLimbs(state.defaultAward),
    monthlyBudget: canonicalLimbs(state.monthlyBudget),
    monthlyPrice: canonicalLimbs(state.monthlyPrice),
    activeMonth: state.activeMonth,
    monthSpend: canonicalLimbs(state.monthSpend),
    monthsRecorded: [...state.monthsRecorded],
    committed: canonicalLimbs(state.committed),
    openReserved: canonicalLimbs(state.openReserved),
    funds: {
      finalized: state.funds.finalized,
      observedAt: state.funds.observedAt,
      asset: state.funds.asset,
      free: canonicalLimbs(state.funds.free),
    },
    clockMs: state.clockMs,
    revision: state.revision,
    sponsor: state.sponsor,
    reviewers: [...state.reviewers].sort((a, b) => a - b),
    first: slotViewOf(state.first),
    second: slotViewOf(state.second),
  };
}

function patchHexOf(digest: number): string {
  const hex = digest.toString(16).padStart(64, "0");
  world.patchHexToId.set(hex, digest);
  return hex;
}

function receiptTextOf(receipt: number): string {
  const text = `rcpt-${receipt}`;
  world.receiptTextToId.set(text, receipt);
  return text;
}

function nextKey(prefix: string): string {
  world.seq += 1;
  return `${prefix}-${world.seq}`.padEnd(16, "0");
}

async function seedProject(projectId: string) {
  const manifest = JSON.stringify({ id: projectId, status: "active", repositories: [{ id: "slop-test/fix-pool" }] });
  const at = new Date(3).toISOString();
  const sha = "a".repeat(64);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'Fix pool driver seed', ?)").bind(projectId, manifest, sha, at),
    db.prepare("INSERT OR IGNORE INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)").bind(projectId, manifest, sha, at, at),
  ]);
}

async function runStore<A, E>(effect: Effect.Effect<A, E, Layer.Success<typeof driverLayer>>): Promise<Outcome> {
  const exit = await runtime.runPromiseExit(effect);
  if (Exit.isFailure(exit)) {
    const err = Cause.squash(exit.cause);
    if (err instanceof FixPoolRefused) return "refused";
    throw err;
  }
  return "accepted";
}

async function dispatched(event: Event, by: number): Promise<Outcome> {
  switch (event.type) {
    case "advanceClock": {
      if (!Number.isSafeInteger(event.nowMs) || event.nowMs <= world.clockMs) return "refused";
      world.clockMs = event.nowMs;
      clock.set(world.clockMs);
      return "accepted";
    }
    case "recordEarlierProgramme": {
      if (world.configured || !world.feeOnTop || by !== earlierRecord) return "refused";
      world.feeOnTop = false;
      return "accepted";
    }
    case "configure": {
      if (world.configured || by !== sponsorId || event.project === "" || event.asset === "") return "refused";
      if (!validLimbs(event.poolBudget) || !validLimbs(event.defaultAward) || !validLimbs(event.monthlyBudget) || !validLimbs(event.monthlyPrice)) return "refused";
      await seedProject(event.project);
      const input = {
        id: programmeId,
        projectId: event.project,
        sponsorGithubId: String(by),
        reviewerGithubIds: reviewers.map(String),
        kind: kindToText[event.kind],
        feeMode: feeModeToText[event.feeMode],
        asset: event.asset,
        poolBudgetMinor: limbsToMinor(event.poolBudget),
        defaultAwardMinor: limbsToMinor(event.defaultAward),
        monthlyBudgetMinor: limbsToMinor(event.monthlyBudget),
        monthlyPriceMinor: limbsToMinor(event.monthlyPrice),
        idempotencyKey: nextKey("configure"),
      };
      const outcome = await runStore(world.feeOnTop ? configureFixProgramme(input) : recordEarlierFixProgramme(input, earlierRecord));
      if (outcome === "accepted") world.configured = true;
      return outcome;
    }
    case "observeFunding": {
      if (!world.configured || !validLimbs(event.snapshot.free)) return "refused";
      return runStore(observeFixProgrammeFunding({
        programmeId,
        observerId: by,
        finalized: event.snapshot.finalized,
        observedAtMs: event.snapshot.observedAt,
        asset: event.snapshot.asset,
        freeMinor: limbsToMinor(event.snapshot.free),
        idempotencyKey: nextKey("funding"),
      }));
    }
    case "openProgramme": {
      if (!world.configured) return "refused";
      return runStore(openFixProgramme(programmeId, String(by), nextKey("open")));
    }
    case "pauseProgramme": {
      if (!world.configured) return "refused";
      return runStore(pauseFixProgramme(programmeId, String(by), nextKey("pause")));
    }
    case "closeProgramme": {
      if (!world.configured) return "refused";
      return runStore(closeFixProgramme(programmeId, String(by), nextKey("close")));
    }
    case "openMonth": {
      if (!world.configured) return "refused";
      return runStore(openContinuousMonth(programmeId, String(by), event.month, nextKey("month")));
    }
    case "registerVulnerability": {
      if (!world.configured || event.findingDigest <= 0 || !validLimbs(event.award)) return "refused";
      const outcome = await runStore(registerKnownVulnerability({
        programmeId,
        vulnerabilityId: `sfv_slot_${event.slotId}_${world.seq + 1}`,
        slotIndex: event.slotId,
        reviewerGithubId: String(by),
        privateFinding: `known-vulnerability-digest-${event.findingDigest}-slot-${event.slotId}`,
        fixedAwardMinor: limbsToMinor(event.award),
        idempotencyKey: nextKey("register"),
      }));
      if (outcome === "accepted") world.findingDigests.set(event.slotId, event.findingDigest);
      return outcome;
    }
    case "submitFix": {
      if (!world.configured || event.patchDigest <= 0) return "refused";
      return runStore(submitVulnerabilityFix({
        programmeId,
        slotIndex: event.slotId,
        fixerGithubId: String(by),
        patchSha256: patchHexOf(event.patchDigest),
        idempotencyKey: nextKey("submit"),
      }));
    }
    case "rejectFix": {
      if (!world.configured) return "refused";
      return runStore(rejectVulnerabilityFix(programmeId, event.slotId, String(by), nextKey("reject")));
    }
    case "acceptFix": {
      if (!world.configured || event.patchDigest <= 0) return "refused";
      return runStore(acceptVulnerabilityFix({
        programmeId,
        slotIndex: event.slotId,
        reviewerGithubId: String(by),
        patchSha256: patchHexOf(event.patchDigest),
        idempotencyKey: nextKey("accept"),
      }));
    }
    case "shipFix": {
      if (!world.configured || event.shippedDigest <= 0) return "refused";
      return runStore(shipVulnerabilityFix({
        programmeId,
        slotIndex: event.slotId,
        reviewerGithubId: String(by),
        patchSha256: patchHexOf(event.shippedDigest),
        idempotencyKey: nextKey("ship"),
      }));
    }
    case "discloseFinding": {
      if (!world.configured || event.approvedDigest <= 0) return "refused";
      return runStore(discloseVulnerabilityFinding({
        programmeId,
        slotIndex: event.slotId,
        reviewerGithubId: String(by),
        patchSha256: patchHexOf(event.approvedDigest),
        idempotencyKey: nextKey("disclose"),
      }));
    }
    case "settleFixPayout": {
      if (!world.configured || event.payout.receipt <= 0 || !validLimbs(event.payout.gross)) return "refused";
      return runStore(settleVulnerabilityPayout({
        programmeId,
        slotIndex: event.slotId,
        observerId: by,
        receiptId: receiptTextOf(event.payout.receipt),
        grossMinor: limbsToMinor(event.payout.gross),
        finalized: event.payout.finalized,
        idempotencyKey: nextKey("settle"),
      }));
    }
  }
}

async function observedSlot(slotIndex: number): Promise<SlotView> {
  const exit = await runtime.runPromiseExit(readPrivateVulnerability(programmeId, slotIndex, String(sponsorId)));
  if (Exit.isFailure(exit)) {
    const err = Cause.squash(exit.cause);
    if (err instanceof FixPoolRefused && err.code === "slot_not_found") return emptySlotView;
    throw err;
  }
  const slot = exit.value;
  return {
    findingDigest: world.findingDigests.get(slotIndex) ?? 0,
    fixedAward: minorToLimbs(slot.fixedAwardMinor),
    stage: textToStage[slot.stage],
    visibility: textToVisibility[slot.visibility],
    fixAuthor: slot.fixAuthorGithubId === null ? 0 : Number(slot.fixAuthorGithubId),
    submittedDigest: slot.submittedPatchSha256 === null ? 0 : (world.patchHexToId.get(slot.submittedPatchSha256) ?? 0),
    acceptedDigest: slot.acceptedPatchSha256 === null ? 0 : (world.patchHexToId.get(slot.acceptedPatchSha256) ?? 0),
    acceptedMonth: slot.acceptedMonth,
    settledReceipt: slot.settledReceiptId === null ? 0 : (world.receiptTextToId.get(slot.settledReceiptId) ?? 0),
  };
}

async function observed(): Promise<View> {
  if (!world.configured) {
    return {
      project: "",
      kind: "FixPool",
      status: "Draft",
      feeOnTop: world.feeOnTop,
      feeMode: world.feeOnTop ? "SponsorOnTop15" : "DeductFromGross75_25",
      asset: "",
      poolBudget: [0],
      defaultAward: [0],
      monthlyBudget: [0],
      monthlyPrice: [0],
      activeMonth: 0,
      monthSpend: [0],
      monthsRecorded: [],
      committed: [0],
      openReserved: [0],
      funds: { finalized: false, observedAt: 0, asset: "", free: [0] },
      clockMs: world.clockMs,
      revision: 0,
      sponsor: sponsorId,
      reviewers: [...reviewers],
      first: emptySlotView,
      second: emptySlotView,
    };
  }
  const pub = await runtime.runPromise(readPublicFixProgramme(programmeId));
  return {
    project: pub.projectId,
    kind: textToKind[pub.kind],
    status: textToStatus[pub.status],
    feeOnTop: pub.feeMode === "sponsor-on-top-15",
    feeMode: textToFeeMode[pub.feeMode],
    asset: pub.asset,
    poolBudget: minorToLimbs(pub.poolBudgetMinor),
    defaultAward: minorToLimbs(pub.defaultAwardMinor),
    monthlyBudget: minorToLimbs(pub.monthlyBudgetMinor),
    monthlyPrice: minorToLimbs(pub.monthlyPriceMinor),
    activeMonth: pub.activeMonth,
    monthSpend: minorToLimbs(pub.monthSpendMinor),
    monthsRecorded: [...pub.monthsRecorded],
    committed: minorToLimbs(pub.committedMinor),
    openReserved: minorToLimbs(pub.openReservedMinor),
    funds: {
      finalized: pub.fundingFinalized,
      observedAt: pub.fundingObservedAt === null ? 0 : Date.parse(pub.fundingObservedAt),
      asset: pub.fundingAsset,
      free: minorToLimbs(pub.fundingFreeMinor),
    },
    clockMs: world.clockMs,
    revision: pub.revision,
    sponsor: sponsorId,
    reviewers: [...reviewers],
    first: await observedSlot(1),
    second: await observedSlot(2),
  };
}

export const driver: Driver<View> & AsyncDisposable = {
  reset: () => {
    memory.reset();
    world = fresh();
    clock.set(3);
  },
  dispatch: (_key, event: Event, by) => dispatched(event, Number(by)),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options<View> = {
  view: viewOf,
  keys: ["fixPools"],
  walks: 8,
  steps: 14,
};
