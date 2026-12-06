// spec/backend/revisionReceipts.md, "Story: Install a project skill from the bytes the registry approved"
import { createHash } from "node:crypto";
import { Layer, ManagedRuntime } from "effect";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/backend__revisionReceipts.conformance.ts";
import type { Event, Receipt, RevisionStore, StoredRevision } from "../../gen/backend__revisionReceipts.ts";
import { storedRevision } from "../../src/projects/public/reads.vibe";
import { bindReceiptDigest } from "../../src/projects/public/receiptDigest.ts";

const projectId = "receipt-driver";
const memory = openMemoryD1(readMigrations());
const db = memory.database;
const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto));

function manifestTextOf(text: number): string {
  return JSON.stringify({ id: projectId, text });
}

function digestNumberOfHex(hex: string): number {
  return Number.parseInt(hex.slice(0, 12), 16);
}

bindReceiptDigest((text) => digestNumberOfHex(createHash("sha256").update(manifestTextOf(text)).digest("hex")));

let served: Receipt[] = [];

async function dispatch(event: Event): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "appendRevision": {
      const existing = await db.prepare("SELECT COUNT(*) AS count FROM project_revisions WHERE project_id = ?").bind(projectId).all();
      const count = Number(existing.results[0]?.count ?? 0);
      if (event.revision !== count + 1 || event.text <= 0) return "refused";
      const manifest = manifestTextOf(event.text);
      const digest = await runtime.runPromise(sha256Hex(manifest));
      const at = "2026-11-01T00:00:00.000Z";
      await db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'driver', ?)")
        .bind(projectId, event.revision, manifest, digest, at).run();
      return "accepted";
    }
    case "serveReceipt": {
      if (event.revision <= 0) return "refused";
      const found = await runtime.runPromise(storedRevision(projectId, event.revision));
      if (found === undefined) return "refused";
      const verified = await runtime.runPromise(sha256Hex(found.manifest));
      if (verified !== found.manifest_sha256) throw new Error("stored revision receipt digest mismatch");
      const parsed = JSON.parse(found.manifest) as { readonly text: number };
      served = [...served, { schemaVersion: 1, revision: event.revision, manifestText: parsed.text, manifestSha256: digestNumberOfHex(found.manifest_sha256) }];
      return "accepted";
    }
  }
}

async function observe(): Promise<RevisionStore> {
  const found = await db.prepare("SELECT revision, manifest, manifest_sha256 FROM project_revisions WHERE project_id = ? ORDER BY revision").bind(projectId).all();
  const rows: StoredRevision[] = found.results.map((row) => {
    const parsed = JSON.parse(String(row.manifest)) as { readonly text: number };
    return {
      revision: Number(row.revision),
      text: parsed.text,
      digest: digestNumberOfHex(String(row.manifest_sha256)),
    };
  });
  return { rows, served: [...served] };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    served = [];
  },
  dispatch: (_key, event: Event) => dispatch(event),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["revisionReceipts"], walks: 8, steps: 12 };
