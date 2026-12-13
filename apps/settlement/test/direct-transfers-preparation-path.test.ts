// spec/settlement/directTransfers.md, "An identical import is a no-op and a contradicting one fails the whole import"
import { Cause, Effect, Exit, Layer } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { webCrypto, sha256Hex } from "@repo/platform/crypto";
import { describe, expect, it } from "vitest";
import { DisclosuresRefused, checkedDisclosures } from "../src/directTransfers/disclosures.vibe";

const citation = 'spec/settlement/directTransfers.md, "An identical import is a no-op and a contradicting one fails the whole import"';
const recipient = "7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV";
const signature = "5".repeat(88);
const preparationJson = JSON.stringify({
  projectId: "eliza",
  cycleId: "2026-09",
  counts: { weight: "10" },
  contributors: [{ actor: { id: "MDQ6VXNlcjEwMQ==", login: "alice" }, weight: "10", wallet: { address: recipient } }],
});

function disclosureJson(preparationPath: string, preparationSha: string) {
  return JSON.stringify({
    schemaVersion: "1",
    kind: "direct-payment-disclosure",
    projectId: "eliza",
    contributionMonth: "2026-09",
    network: "solana-mainnet",
    asset: "USDC",
    preparation: { path: preparationPath, sha256: preparationSha, totalWeight: "10" },
    reconstructedBasis: { capMinor: "5000000", denominatorWeight: "10", rounding: "half-up", allocatedMinor: "5000000", overCapMinor: "0" },
    totals: { rows: 1, observedTransfers: 1, observedAmountMinor: "5000000", allocatedMinor: "5000000", byState: { "paid-direct": { rows: 1, amountMinor: "5000000" } } },
    rows: [
      {
        actorId: "MDQ6VXNlcjEwMQ==",
        login: "alice",
        publishedWeight: "10",
        effectiveWeight: "10",
        entitlementMinor: "5000000",
        wallet: recipient,
        state: "paid-direct",
        observed: { signature, slot: 123, blockTime: "2026-10-01T00:00:00.000Z", recipient, amountMinor: "5000000" },
      },
    ],
  });
}

async function runCheck(
  setup: (
    fs: FileSystem.FileSystem,
    path: Path.Path,
    parent: string,
    root: string,
    outsidePrep: string,
    prepSha: string,
  ) => Effect.Effect<string, unknown>,
) {
  const program = Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const parent = yield* fs.makeTempDirectoryScoped();
      const root = path.join(parent, "repo");
      const sibling = path.join(parent, "repo-outside");
      yield* fs.makeDirectory(path.join(root, "disclosures"), { recursive: true });
      yield* fs.makeDirectory(path.join(root, "reviewed"), { recursive: true });
      yield* fs.makeDirectory(sibling, { recursive: true });
      const outsidePrep = path.join(sibling, "secret-prep.json");
      yield* fs.writeFileString(outsidePrep, preparationJson);
      const prepSha = yield* sha256Hex(preparationJson);
      const declaredPath = yield* setup(fs, path, parent, root, outsidePrep, prepSha);
      yield* fs.writeFileString(path.join(root, "disclosures", "2026-09-eliza.json"), disclosureJson(declaredPath, prepSha));
      const outcome = yield* Effect.exit(checkedDisclosures(root));
      if (Exit.isSuccess(outcome)) return { ok: true as const, count: outcome.value.length };
      const failure = Cause.squash(outcome.cause);
      return {
        ok: false as const,
        tag: failure instanceof DisclosuresRefused ? failure._tag : String(failure),
        failures: failure instanceof DisclosuresRefused ? failure.failures : [String(failure)],
      };
    }),
  );
  return Effect.runPromise(Effect.provide(program, Layer.mergeAll(NodeServices.layer, webCrypto)));
}

describe("checkedDisclosures preparation path confinement", () => {
  it(`refuses parent traversal, prefix-sibling traversal, absolute paths, and escaping symlinks (${citation})`, async () => {
    const parentTraversal = await runCheck(() => Effect.succeed("../repo-outside/secret-prep.json"));
    expect(parentTraversal.ok).toBe(false);
    expect(parentTraversal.ok ? [] : parentTraversal.failures[0]).toContain("escapes the disclosure root");

    const absoluteTarget = await runCheck((_fs, _path, _parent, _root, outsidePrep) => Effect.succeed(outsidePrep));
    expect(absoluteTarget.ok).toBe(false);
    expect(absoluteTarget.ok ? [] : absoluteTarget.failures[0]).toContain("escapes the disclosure root");

    const escapingSymlink = await runCheck((fs, path, _parent, root, outsidePrep) =>
      Effect.gen(function* () {
        const link = path.join(root, "reviewed", "linked-prep.json");
        yield* fs.symlink(outsidePrep, link);
        return "reviewed/linked-prep.json";
      }),
    );
    expect(escapingSymlink.ok).toBe(false);
    expect(escapingSymlink.ok ? [] : escapingSymlink.failures[0]).toContain("escapes the disclosure root");
  });

  it(`still accepts a normal preparation file and a ..-prefixed filename inside the disclosure root (${citation})`, async () => {
    const normal = await runCheck((fs, path, _parent, root) =>
      Effect.gen(function* () {
        yield* fs.writeFileString(path.join(root, "reviewed", "eliza-2026-09.json"), preparationJson);
        return "reviewed/eliza-2026-09.json";
      }),
    );
    expect(normal).toEqual({ ok: true, count: 1 });

    const dotPrefixed = await runCheck((fs, path, _parent, root) =>
      Effect.gen(function* () {
        yield* fs.writeFileString(path.join(root, "..eliza-2026-09.json"), preparationJson);
        return "..eliza-2026-09.json";
      }),
    );
    expect(dotPrefixed).toEqual({ ok: true, count: 1 });
  });
});
