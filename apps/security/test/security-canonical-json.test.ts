import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/admission/binding.ts";
import { ownerChangeOf, reservedMinor } from "../src/program/manifest.ts";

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

describe("reservedMinor", () => {
  it('reserves nothing for an unreadable free amount and the full free amount when availability is unreadable, instead of echoing a raw amount (spec/security/program.md, "A program revision needs current owner authority and exact split rules")', () => {
    const funds = (freeMinor: string, availableMinor: string) => ({
      currency: "USDC", decimals: 6, network: "base", freeMinor, snapshotAt: "2026-12-13T00:00:00.000Z",
      availableMinor, assetAddress: "0x0000000000000000000000000000000000000001", deploymentNetwork: "base-mainnet",
    });
    assert.strictEqual(reservedMinor(funds("-50", "0")), "0");
    assert.strictEqual(reservedMinor(funds("abc", "0")), "0");
    assert.strictEqual(reservedMinor(funds("100", "x")), "100");
    assert.strictEqual(reservedMinor(funds("100", "30")), "70");
    assert.strictEqual(reservedMinor(funds("30", "100")), "0");
  });
});
