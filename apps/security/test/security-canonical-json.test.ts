import { assert, describe, it } from "@effect/vitest";
import { canonicalJson, inventoryBinds, reportEvidence } from "../src/admission/binding.ts";
import type { ScanResult } from "../src/admission/result.ts";
import { ownerChangeOf } from "../src/program/manifest.ts";

describe("canonicalJson", () => {
  it('omits undefined object entries, maps sparse or undefined array elements to null, and orders keys by UTF-16 code units (spec/security/admission.md, "An assessment is bound to its queued revision, commit and template")', () => {
    const sparse: unknown[] = [1];
    sparse[2] = 3;
    const encoded = canonicalJson({ a: 1, B: 2, _: 3, omitted: undefined, list: [1, undefined, 2], sparse });
    assert.deepStrictEqual(
      {
        encoded,
        parsed: JSON.parse(encoded) as unknown,
        sameWithoutUndefined: canonicalJson({ a: 1, skipped: undefined }) === canonicalJson({ a: 1 }),
        topLevelDistinct: canonicalJson(undefined) !== canonicalJson(null),
      },
      {
        encoded: '{"B":2,"_":3,"a":1,"list":[1,null,2],"sparse":[1,null,3]}',
        parsed: { B: 2, _: 3, a: 1, list: [1, null, 2], sparse: [1, null, 3] },
        sameWithoutUndefined: true,
        topLevelDistinct: true,
      },
    );
  });
});

describe("program manifest canonical comparison", () => {
  it('treats key-reordered settlement and approvers as unchanged (spec/security/program.md, "A program revision needs current owner authority and exact split rules")', () => {
    const previous = {
      settlement: { chain: "base", deployments: [{ network: "base-mainnet", vault: "0x1", asset: "0x2" }] },
      approvers: { technical: [{ githubId: "1", login: "a" }] },
      sponsor: { githubId: "1" },
    };
    const next = {
      settlement: { deployments: [{ asset: "0x2", vault: "0x1", network: "base-mainnet" }], chain: "base" },
      approvers: { technical: [{ login: "a", githubId: "1" }] },
      sponsor: { githubId: "1" },
    };
    const change = ownerChangeOf({
      previous, next, effectiveStatus: "open", actorGithubId: "1",
      canManageContacts: false, splitApprover: false, fundsAvailable: true,
    });
    assert.deepStrictEqual(
      { settlementChanged: change.settlementChanged, contactsChanged: change.contactsChanged },
      { settlementChanged: false, contactsChanged: false },
    );
    const semantic = ownerChangeOf({
      previous,
      next: { ...next, settlement: { chain: "base", deployments: [{ network: "base-mainnet", vault: "0x9", asset: "0x2" }] } },
      effectiveStatus: "open", actorGithubId: "1",
      canManageContacts: false, splitApprover: false, fundsAvailable: true,
    });
    assert.strictEqual(semantic.settlementChanged, true);
  });
});

describe("report and inventory binding canonical comparison", () => {
  const execution = {
    isolation: "sandbox",
    imageSha256: "a".repeat(64),
    runId: "execution-1",
    reason: "Inspect acquired native artifacts in disposable sandboxes",
    startedAt: "2026-11-19T00:00:00.000Z",
    completedAt: "2026-11-19T00:01:00.000Z",
    secretsProvided: false,
    egress: "default-deny",
  };
  const result = {
    assessed: { sourceInventorySha256: "b".repeat(64), inputManifestSha256: "c".repeat(64) },
    execution,
    artifacts: [],
  } as unknown as ScanResult;
  const reordered = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).reverse());

  it('accepts a report whose execution object is serialised with a different key order (spec/security/admission.md, "Evidence durability precedes a clean or malicious publication")', () => {
    const report = {
      schemaVersion: "slop-scan-report-v2",
      assessmentId: "vet_test",
      sourceInventorySha256: "b".repeat(64),
      inventorySha256: "c".repeat(64),
      findings: [],
      downloads: [],
      execution: reordered(execution),
      executionEvidenceSha256s: ["d".repeat(64)],
      visibilityGaps: [],
      reviews: [],
    };
    assert.deepStrictEqual(reportEvidence(report, result, "vet_test"), ["d".repeat(64)]);
    const changed = { ...report, execution: { ...execution, runId: "execution-2" } };
    assert.strictEqual(reportEvidence(changed, result, "vet_test"), undefined);
  });

  it('accepts key-reordered inventory classifications, media and items, but not changed or reordered items (spec/security/admission.md, "Evidence durability precedes a clean or malicious publication")', () => {
    const source = {
      schemaVersion: "slop-scan-inventory-v2",
      classifications: [{ path: "a.ts", surfaces: ["source"] }],
      media: [{ path: "a.png", sha256: "e".repeat(64) }],
      items: [{ id: "a.ts", text: "export const a = 1;", sha256: "f".repeat(64) }],
      artifacts: [],
      visibilityGaps: [],
    };
    const added = { id: "execution:run-1", text: "{}", sha256: "0".repeat(64) };
    const final = {
      visibilityGaps: [],
      artifacts: [],
      items: [reordered(source.items[0] as Record<string, unknown>), reordered(added)],
      media: [reordered(source.media[0] as Record<string, unknown>)],
      classifications: [reordered(source.classifications[0] as Record<string, unknown>)],
      schemaVersion: "slop-scan-inventory-v2",
    };
    assert.strictEqual(inventoryBinds(source, final, result, [added]), true);
    const changedText = { ...final, items: [{ ...source.items[0], text: "export const a = 2;" }, added] };
    assert.strictEqual(inventoryBinds(source, changedText, result, [added]), false);
    const swapped = { ...final, items: [added, source.items[0]] };
    assert.strictEqual(inventoryBinds(source, swapped, result, [added]), false);
  });
});
