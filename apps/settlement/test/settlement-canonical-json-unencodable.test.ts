// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"
import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonicalJson unencodable values", () => {
  it("a bigint, a cycle, or a non-finite number is omitted like undefined, never thrown or read as null", () => {
    const cyclic: Record<string, unknown> = { name: "cycle" };
    cyclic.self = cyclic;
    const shared = { amount: 7 };
    assert.deepStrictEqual(
      {
        bigint: canonicalJson({ amount: 1n, kept: true }),
        cyclic: canonicalJson(cyclic),
        cyclicList: canonicalJson([1, cyclic]),
        nonFinite: canonicalJson({ nan: Number.NaN, infinite: Number.POSITIVE_INFINITY, kept: null }),
        sharedTwice: canonicalJson({ first: shared, second: shared }),
        topLevel: canonicalJson(1n),
      },
      {
        bigint: '{"kept":true}',
        cyclic: '{"name":"cycle"}',
        cyclicList: '[1,{"name":"cycle"}]',
        nonFinite: '{"kept":null}',
        sharedTwice: '{"first":{"amount":7},"second":{"amount":7}}',
        topLevel: "undefined",
      },
    );
  });
});
