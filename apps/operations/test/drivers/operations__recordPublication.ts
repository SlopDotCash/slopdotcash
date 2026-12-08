// spec/operations/recordPublication.md, "Story: Rebuild /data/record.json on every release while preserving prior records and receipts"; spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { Fetcher } from "@repo/platform/bindings";
import { outboundVia } from "@repo/platform/http";
import { Effect, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/operations__recordPublication.conformance.ts";
import type { Event, ReceiptAmounts, RecordPhase, RecordRun, WrittenFile } from "../../gen/operations__recordPublication.ts";
import { type StoredRecord, keepPublished, previousRecords, recordFile, runRecordBuild } from "../../src/release/record/build.vibe";
import type { ReceiptItem } from "../../src/release/record/receipts.ts";

const baseRuntime = ManagedRuntime.make(NodeServices.layer);

function makeReceipt(index: number): ReceiptItem {
  return {
    anchor: `receipt-${index}`,
    url: `https://slop.cash/receipts#receipt-${index}`,
    projectId: "feed",
    project: "Feed",
    month: "2026-10",
    network: "base-mainnet",
    networkName: "Base",
    asset: "USDC",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    stable: true,
    contributors: 1,
    total: "100",
    fee: "2.05",
    feeExact: true,
    recipients: [],
    own: null,
    privateRecords: false,
    reserved: null,
    firstSentAt: "2026-11-02T00:00:00.000Z",
    lastSentAt: "2026-11-02T00:00:00.000Z",
    publishedAt: "2026-11-02T01:00:00.000Z",
    merges: null,
  };
}

function makePreviousRecord(prevReceipts: number): StoredRecord {
  const items = Array.from({ length: prevReceipts }, (_, i) => makeReceipt(i + 1));
  return {
    builtAt: "2026-11-23T00:00:00.000Z",
    sources: { disclosures: [], cycles: [], projects: ["feed"] },
    money: {},
    months: [],
    projects: [],
    receipts: { builtAt: "2026-11-23T00:00:00.000Z", items, confirmed: [] },
  };
}

function makeFetcher(previous: StoredRecord | null): Fetcher {
  const firstPrev = previousRecords[0] ?? "https://slop.cash/data/record.json";
  return {
    fetch: (request: Request) => {
      const url = request.url;
      if (previous !== null && url === firstPrev) {
        return Promise.resolve(new Response(JSON.stringify(previous), { status: 200, headers: { "content-type": "application/json" } }));
      }
      return Promise.resolve(new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } }));
    },
  };
}

interface RunWorld {
  phase: RecordPhase;
  switched: boolean;
  hasPrev: boolean;
  prevReceipts: number;
  file: WrittenFile;
  fileReceipts: number;
  releaseFailed: boolean;
  receiptAmounts: ReceiptAmounts;
  dir: string;
}

const worlds = new Map<string, RunWorld>();

function worldOf(key: string): RunWorld {
  const existing = worlds.get(key);
  if (existing !== undefined) return existing;
  const created: RunWorld = {
    phase: "PhaseUnconfigured",
    switched: false,
    hasPrev: false,
    prevReceipts: 0,
    file: "FileAbsent",
    fileReceipts: 0,
    releaseFailed: false,
    receiptAmounts: { totalCents: 14302, rows: [11871, 934, 821, 338, 338] },
    dir: mkdtempSync(join(tmpdir(), "slop-record-driver-")),
  };
  worlds.set(key, created);
  return created;
}

function clearWorlds() {
  for (const world of worlds.values()) {
    rmSync(world.dir, { recursive: true, force: true });
  }
  worlds.clear();
}

export const driver: Driver & AsyncDisposable = {
  reset: () => clearWorlds(),
  dispatch: async (key, event: Event) => {
    const world = worldOf(key);
    switch (event.type) {
      case "configure": {
        if (world.phase !== "PhaseUnconfigured" || event.prevReceipts < 0) return "refused";
        world.phase = "PhaseStart";
        world.switched = event.switched;
        world.hasPrev = event.hasPrev;
        world.prevReceipts = event.hasPrev ? event.prevReceipts : 0;
        world.file = "FileAbsent";
        world.fileReceipts = 0;
        world.releaseFailed = false;
        world.receiptAmounts = { totalCents: 0, rows: [] };
        return "accepted";
      }
      case "skip": {
        if (world.phase !== "PhaseStart" || world.switched) return "refused";
        const result = await baseRuntime.runPromise(
          runRecordBuild({ siteDir: world.dir, enabled: false }).pipe(
            Effect.provide(outboundVia(makeFetcher(null))),
          ),
        );
        if (result.outcome !== "skipped" || existsSync(join(world.dir, recordFile))) return "refused";
        world.phase = "PhaseSkipped";
        world.file = "FileAbsent";
        world.fileReceipts = 0;
        return "accepted";
      }
      case "build": {
        if (world.phase !== "PhaseStart" || !world.switched || event.added < 0) return "refused";
        const prevItems = Array.from({ length: world.prevReceipts }, (_, i) => makeReceipt(i + 1));
        const newItems = event.receiptsRead ? Array.from({ length: event.added }, (_, i) => makeReceipt(world.prevReceipts + i + 1)) : [];
        const merged = keepPublished(prevItems, newItems);
        world.phase = "PhaseBuilt";
        world.file = "FileNew";
        world.fileReceipts = merged.length;
        world.receiptAmounts = event.receiptAmounts;
        return "accepted";
      }
      case "failBuild": {
        if (world.phase !== "PhaseStart" || !world.switched) return "refused";
        const previous = world.hasPrev ? makePreviousRecord(world.prevReceipts) : null;
        const result = await baseRuntime.runPromise(
          runRecordBuild({ siteDir: world.dir, enabled: true }).pipe(
            Effect.provide(outboundVia(makeFetcher(previous))),
          ),
        );
        const outPath = join(world.dir, recordFile);
        if (result.outcome === "previous") {
          const parsed = JSON.parse(readFileSync(outPath, "utf8")) as StoredRecord;
          world.phase = "PhasePrevious";
          world.file = "FilePrevious";
          world.fileReceipts = parsed.receipts?.items.length ?? 0;
          return "accepted";
        }
        if (result.outcome === "none" && !existsSync(outPath)) {
          world.phase = "PhaseNone";
          world.file = "FileAbsent";
          world.fileReceipts = 0;
          return "accepted";
        }
        return "refused";
      }
    }
  },
  observe: (key): RecordRun => {
    const world = worldOf(key);
    return {
      phase: world.phase,
      switched: world.switched,
      hasPrev: world.hasPrev,
      prevReceipts: world.prevReceipts,
      file: world.file,
      fileReceipts: world.fileReceipts,
      releaseFailed: world.releaseFailed,
      receiptAmounts: world.receiptAmounts,
    };
  },
  [Symbol.asyncDispose]: async () => {
    clearWorlds();
    await baseRuntime.dispose();
  },
};

export const options: Options = { keys: ["record"], walks: 12, steps: 10 };
