// spec/settlement/payoutIdentityHold.md, "Thresholds start disabled, payer entities start unassigned, and only operators change them or record verifications"; spec/settlement/payoutIdentityHold.md, "A payout above an active threshold waits in Held until cleared, and terminal decisions never change"
import { readFileSync } from "node:fs";
import path from "node:path";
import { Effect, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { type StartedWorker, database, migrate, startWorker } from "@repo/platform/testing";
import { migrationsDir } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/settlement__payoutIdentityHold.conformance.ts";
import type {
  Event,
  HoldSender,
  IdentityHoldLedger,
  PayerDecision,
  PayerEntities,
  PayoutGateRecord,
  TaxFormKind,
  ThresholdDecision,
  Thresholds,
  VerificationStatus,
} from "../../gen/settlement__payoutIdentityHold.ts";
import {
  cancelPayoutHold,
  decodedIdentityHoldEvent,
  evaluatePayoutHold,
  loadIdentityHoldLedger,
  payerToSlug,
  programmeToSlug,
  recordIdentityVerification,
  releasePayoutHold,
  revokeIdentityVerification,
  setProgrammePayerEntity,
  setProgrammeThreshold,
} from "../../src/identityHold/store.vibe";

interface VerificationView {
  readonly actor: number;
  readonly status: VerificationStatus;
  readonly formKind: TaxFormKind;
  readonly verifiedAt: number;
  readonly revokedAt: number;
}

interface LedgerView {
  readonly now: number;
  readonly thresholds: Thresholds;
  readonly payers: PayerEntities;
  readonly verifications: ReadonlyArray<VerificationView>;
  readonly payouts: ReadonlyArray<PayoutGateRecord>;
  readonly thresholdHistory: ReadonlyArray<ThresholdDecision>;
  readonly payerHistory: ReadonlyArray<PayerDecision>;
}

const toView = (state: IdentityHoldLedger): LedgerView => ({
  now: state.now,
  thresholds: state.thresholds,
  payers: state.payers,
  verifications: state.verifications.map((v) => ({
    actor: v.actor,
    status: v.status,
    formKind: v.formKind,
    verifiedAt: v.verifiedAt,
    revokedAt: v.revokedAt,
  })),
  payouts: state.payouts,
  thresholdHistory: state.thresholdHistory,
  payerHistory: state.payerHistory,
});

const isoFor = (seconds: number) => new Date(seconds * 1000).toISOString();

const runtimeOver = (db: Awaited<ReturnType<typeof database>>) => ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto));

const migrationStatements = readFileSync(path.join(migrationsDir, "0232_payout_identity_holds.sql"), "utf8")
  .replace(/^--.*$/gmu, "")
  .trim()
  .split(/;\s*\n+/u)
  .map((stmt) => stmt.trim())
  .filter((stmt) => stmt.length > 0);

const resetStatements = [
  "DROP TABLE IF EXISTS payout_identity_holds",
  "DROP TABLE IF EXISTS payout_identity_verification_events",
  "DROP TABLE IF EXISTS payout_identity_verifications",
  "DROP TABLE IF EXISTS payout_identity_config_decisions",
  "DROP TABLE IF EXISTS payout_identity_thresholds",
  ...migrationStatements,
];

interface World {
  readonly mf: StartedWorker;
  readonly db: Awaited<ReturnType<typeof database>>;
  readonly runtime: ReturnType<typeof runtimeOver>;
  nowSeconds: number;
}

let world: World | undefined;

const open = async (): Promise<World> => {
  const mf = startWorker({ d1: { SLOP_DB: `payout-identity-hold-${Date.now()}` } });
  const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
  if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
  const db = await database(mf, "SLOP_DB");
  return { mf, db, runtime: runtimeOver(db), nowSeconds: 1 };
};

const current = async () => (world ??= await open());

const resetTables = async (w: World) => {
  await w.db.batch(resetStatements.map((stmt) => w.db.prepare(stmt)));
  w.nowSeconds = 1;
};

const OPERATOR_ID = "1001";

const dispatchEvent = async (event: Event, by: HoldSender) => {
  const w = await current();
  const nowIso = isoFor(w.nowSeconds);

  if (event.type === "observeClock") {
    if (!Number.isSafeInteger(event.now) || event.now <= w.nowSeconds) return "refused" as const;
    w.nowSeconds = event.now;
    return "accepted" as const;
  }

  if (event.type === "setThreshold") {
    if (by !== "OperatorSender" || event.thresholdMicro < 0) return "refused" as const;
    return w.runtime.runPromise(
      setProgrammeThreshold({
        programme: programmeToSlug(event.programme),
        thresholdMicro: event.thresholdMicro === 0 ? null : event.thresholdMicro,
        reason: "conformance",
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "setPayerEntity") {
    const slug = payerToSlug(event.payer);
    if (by !== "OperatorSender" || slug === null) return "refused" as const;
    return w.runtime.runPromise(
      setProgrammePayerEntity({
        programme: programmeToSlug(event.programme),
        payer: slug,
        reason: "conformance",
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "recordVerification") {
    if (by !== "OperatorSender" || event.actor <= 0 || event.formKind === "NoTaxForm") return "refused" as const;
    return w.runtime.runPromise(
      recordIdentityVerification({
        githubUserId: String(event.actor),
        formKind: event.formKind,
        evidenceRef: `conformance-${event.actor}-${w.nowSeconds}`,
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "revokeVerification") {
    if (by !== "OperatorSender" || event.actor <= 0) return "refused" as const;
    return w.runtime.runPromise(
      revokeIdentityVerification({
        githubUserId: String(event.actor),
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "evaluatePayout") {
    if (by === "PublicSender" || event.obligation <= 0 || event.actor <= 0 || event.amountMicro <= 0) return "refused" as const;
    return w.runtime.runPromise(
      evaluatePayoutHold({
        obligationId: event.obligation,
        githubUserId: String(event.actor),
        programme: programmeToSlug(event.programme),
        amountMicro: event.amountMicro,
        nowIso,
        caller: by === "OperatorSender" ? "operator" : "settlement",
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "releaseHold") {
    if (by === "PublicSender" || event.obligation <= 0) return "refused" as const;
    return w.runtime.runPromise(
      releasePayoutHold({
        obligationId: event.obligation,
        resolvedByGithubId: by === "OperatorSender" ? OPERATOR_ID : null,
        nowIso,
        caller: by === "OperatorSender" ? "operator" : "settlement",
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (by !== "OperatorSender" || event.obligation <= 0) return "refused" as const;
  return w.runtime.runPromise(
    cancelPayoutHold({
      obligationId: event.obligation,
      operatorGithubId: OPERATOR_ID,
      nowIso,
    }).pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), IdentityHoldInputInvalid: () => Effect.succeed("refused" as const) }),
    ),
  );
};

const observed = async (): Promise<LedgerView> => {
  const w = await current();
  const state = await w.runtime.runPromise(loadIdentityHoldLedger(isoFor(w.nowSeconds)));
  return toView(state);
};

const parseBy = (by: unknown): HoldSender | undefined =>
  by === "OperatorSender" || by === "SettlementSender" || by === "PublicSender" ? by : undefined;

export const driver: Driver<LedgerView> & AsyncDisposable = {
  reset: async () => {
    const w = await current();
    await resetTables(w);
  },
  dispatch: (_key, event: Event, by) => {
    const sender = parseBy(by);
    if (sender === undefined) return Promise.resolve("refused");
    return dispatchEvent(event, sender);
  },
  receive: async (_key, raw, by) => {
    const sender = parseBy(by);
    if (sender === undefined) return "refused";
    const decoded = await Effect.runPromise(
      decodedIdentityHoldEvent(raw).pipe(Effect.catchTags({ NotAnEvent: () => Effect.succeed(undefined) })),
    );
    if (decoded === undefined) return "refused";
    return dispatchEvent(decoded, sender);
  },
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    if (world !== undefined) {
      await world.runtime.dispose();
      await world.mf.dispose();
    }
  },
};

export const options: Options<LedgerView> = {
  keys: ["identityHold"],
  view: toView,
  walks: 6,
  steps: 10,
};
