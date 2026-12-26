import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonicalJson", () => {
  it('omits undefined object entries, maps sparse or undefined array elements to null, and orders keys by UTF-16 code units (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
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

  it('a circular or BigInt value names no canonical JSON instead of throwing (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    assert.deepStrictEqual(
      [canonicalJson(circular), canonicalJson({ amount: 1n }), canonicalJson([1n])],
      ["undefined", "undefined", "undefined"],
    );
  });
});
