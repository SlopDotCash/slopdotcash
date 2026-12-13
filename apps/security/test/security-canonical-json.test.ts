import { assert, describe, it } from "@effect/vitest";
import { canonicalJson, executionItem } from "../src/admission/binding.ts";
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

describe("executionItem evidence times", () => {
  const sha = "a".repeat(64);
  const result = {
    execution: { imageSha256: sha, startedAt: "2026-02-01T00:00:00.000Z", completedAt: "2026-03-10T00:00:00.000Z" },
  } as unknown as ScanResult;
  const evidence = (startedAt: string, completedAt: string) => new TextEncoder().encode(JSON.stringify({
    schema: "slop-isolated-artifact-v1",
    runId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    startedAt,
    completedAt,
    imageSha256: sha,
    sourceSha: "f".repeat(40),
    artifactSha256: sha,
    interpreter: "binary",
    internetEnabled: false,
    status: "exited",
    exitCode: 0,
    outputComplete: true,
    stdoutBase64: "",
    stderrBase64: "",
  }));
  const requested = new Set([sha]);

  it('refuses evidence whose startedAt is an impossible date that Date.parse rolls into the execution window (spec/security/admission.md, "Evidence durability precedes a clean or malicious publication")', () => {
    assert.strictEqual(executionItem(evidence("2026-02-30T10:00:00.000Z", "2026-03-03T10:00:00.000Z"), requested, result), undefined);
    assert.strictEqual(executionItem(evidence("Feb 28 2026", "2026-03-01T10:00:00.000Z"), requested, result), undefined);
    assert.notStrictEqual(executionItem(evidence("2026-02-28T10:00:00.000Z", "2026-03-01T10:00:00.000Z"), requested, result), undefined);
  });
});
