import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonicalJson non-finite and bigint leaves", () => {
  it('tells a non-finite number and a bigint from null and from their string spellings (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
    assert.deepStrictEqual(
      {
        nan: canonicalJson({ a: Number.NaN }),
        nullLeaf: canonicalJson({ a: null }),
        infinity: canonicalJson({ a: Number.POSITIVE_INFINITY }),
        negativeInfinity: canonicalJson({ a: Number.NEGATIVE_INFINITY }),
        bigint: canonicalJson({ a: 1n }),
        number: canonicalJson({ a: 1 }),
        string: canonicalJson({ a: "1n" }),
      },
      {
        nan: '{"a":NaN}',
        nullLeaf: '{"a":null}',
        infinity: '{"a":Infinity}',
        negativeInfinity: '{"a":-Infinity}',
        bigint: '{"a":1n}',
        number: '{"a":1}',
        string: '{"a":"1n"}',
      },
    );
  });
});
