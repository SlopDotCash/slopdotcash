// spec/settlement/usdInvoices.md, "Each invoice moves strictly forward across Issued, PaidAwaitingFunding, VaultFunded, RefundRequested, Refunded or Voided"; spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"
import { readFileSync } from "node:fs";
import path from "node:path";
import { Effect, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { type StartedWorker, database, migrate, startWorker } from "@repo/platform/testing";
import { migrationsDir } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/settlement__usdInvoices.conformance.ts";
import type { DepositLink, Event, InvoiceLedger, InvoiceSender, InvoiceStatus } from "../../gen/settlement__usdInvoices.ts";
import {
  completeInvoiceRefund,
  decodedUsdInvoiceEvent,
  issueUsdInvoice,
  linkVaultFunding,
  loadInvoiceLedger,
  recordUsdPayment,
  requestInvoiceRefund,
  voidUsdInvoice,
} from "../../src/invoices/store.vibe";

interface InvoiceView {
  readonly id: number;
  readonly project: string;
  readonly programme: string;
  readonly funderName: string;
  readonly amountCents: number;
  readonly gapLimit: number;
  readonly status: InvoiceStatus;
  readonly issuedAt: number;
  readonly paidAt: number;
  readonly resolvedAt: number;
  readonly deposit: DepositLink;
}

interface InvoiceLedgerView {
  readonly now: number;
  readonly invoices: ReadonlyArray<InvoiceView>;
}

const toView = (state: InvoiceLedger): InvoiceLedgerView => ({
  now: state.now,
  invoices: state.invoices.map((item) => ({
    id: item.id,
    project: item.project,
    programme: item.programme,
    funderName: item.funderName,
    amountCents: item.amountCents,
    gapLimit: item.gapLimit,
    status: item.status,
    issuedAt: item.issuedAt,
    paidAt: item.paidAt,
    resolvedAt: item.resolvedAt,
    deposit: item.deposit,
  })),
});

const isoFor = (seconds: number) => new Date(seconds * 1000).toISOString();
const runtimeOver = (db: Awaited<ReturnType<typeof database>>) => ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto));

const migrationStatements = readFileSync(path.join(migrationsDir, "0233_usd_invoices.sql"), "utf8")
  .replace(/^--.*$/gmu, "")
  .trim()
  .split(/;\s*\n+/u)
  .map((stmt) => stmt.trim())
  .filter((stmt) => stmt.length > 0);

const resetStatements = [
  "DROP TABLE IF EXISTS usd_invoice_events",
  "DROP TABLE IF EXISTS usd_invoices",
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
  const mf = startWorker({ d1: { SLOP_DB: `usd-invoices-${Date.now()}` } });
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

const dispatchEvent = async (event: Event, by: InvoiceSender) => {
  const w = await current();
  const nowIso = isoFor(w.nowSeconds);

  if (event.type === "observeClock") {
    if (!Number.isSafeInteger(event.now) || event.now <= w.nowSeconds) return "refused" as const;
    w.nowSeconds = event.now;
    return "accepted" as const;
  }

  if (by !== "OperatorSender") return "refused" as const;

  if (event.type === "issueInvoice") {
    return w.runtime.runPromise(
      issueUsdInvoice({
        id: event.id,
        invoiceNumber: `INV-${event.id}`,
        projectId: event.project,
        programmeKind: event.programme,
        funderName: event.funderName,
        funderUrl: null,
        amountCents: event.amountCents,
        gapLimitSeconds: event.gapLimit,
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "voidInvoice") {
    return w.runtime.runPromise(
      voidUsdInvoice({ id: event.id, operatorGithubId: OPERATOR_ID, nowIso }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "recordPayment") {
    return w.runtime.runPromise(
      recordUsdPayment({ id: event.id, paymentRef: `wire-${event.id}-${w.nowSeconds}`, operatorGithubId: OPERATOR_ID, nowIso }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  if (event.type === "recordVaultFunding") {
    return w.runtime.runPromise(
      linkVaultFunding({
        id: event.id,
        deposit: event.deposit,
        verifyRecordedDeposit: false,
        operatorGithubId: OPERATOR_ID,
        nowIso,
      }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({
          Rejected: () => Effect.succeed("refused" as const),
          UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const),
          VaultDepositMissing: () => Effect.succeed("refused" as const),
          VaultDepositMismatch: () => Effect.succeed("refused" as const),
        }),
      ),
    );
  }

  if (event.type === "requestRefund") {
    return w.runtime.runPromise(
      requestInvoiceRefund({ id: event.id, operatorGithubId: OPERATOR_ID, nowIso }).pipe(
        Effect.as("accepted" as const),
        Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const) }),
      ),
    );
  }

  return w.runtime.runPromise(
    completeInvoiceRefund({ id: event.id, refundRef: `refund-${event.id}-${w.nowSeconds}`, operatorGithubId: OPERATOR_ID, nowIso }).pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), UsdInvoiceInputInvalid: () => Effect.succeed("refused" as const) }),
    ),
  );
};

const observed = async (): Promise<InvoiceLedgerView> => {
  const w = await current();
  const state = await w.runtime.runPromise(loadInvoiceLedger(isoFor(w.nowSeconds)));
  return toView(state);
};

const parseBy = (by: unknown): InvoiceSender | undefined =>
  by === "OperatorSender" || by === "PublicSender" ? by : undefined;

export const driver: Driver<InvoiceLedgerView> & AsyncDisposable = {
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
      decodedUsdInvoiceEvent(raw).pipe(Effect.catchTags({ NotAnEvent: () => Effect.succeed(undefined) })),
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

export const options: Options<InvoiceLedgerView> = {
  keys: ["usdInvoices"],
  view: toView,
  walks: 6,
  steps: 10,
};
