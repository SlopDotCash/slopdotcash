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

  it('never throws and does not collide non-JSON values with JSON ones (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    const shared = { x: 1 };
    assert.deepStrictEqual(
      {
        bigint: canonicalJson({ a: 1n }) !== canonicalJson({ a: "1n" }),
        date: canonicalJson({ a: new Date(0) }) !== canonicalJson({ a: {} }),
        map: canonicalJson({ a: new Map([["k", 1]]) }) !== canonicalJson({ a: {} }),
        circular: canonicalJson(circular),
        sharedNotCircular: canonicalJson({ a: shared, b: shared }),
        regexp: canonicalJson(/x/gi) !== canonicalJson({}) && canonicalJson(/x/gi) !== canonicalJson(/y/gi),
        boxed: canonicalJson(new Number(1)) !== canonicalJson({}) && canonicalJson(new Number(1)) !== canonicalJson(new Number(2)),
        error: canonicalJson(new Error("boom")) !== canonicalJson({}) && canonicalJson(new Error("boom")) !== canonicalJson(new Error("bam")),
        bytes: canonicalJson(new Uint8Array([1, 2])) !== canonicalJson({ 0: 1, 1: 2 }) && canonicalJson(new Uint8Array([1, 2])) !== canonicalJson(new Uint8Array([1, 3])),
        boxedSymbol: canonicalJson(Object(Symbol("a"))) !== canonicalJson(Object(Symbol("b"))),
        boxedBigInt: canonicalJson(Object(1n)) !== canonicalJson(Object(2n)),
      },
      {
        bigint: true,
        date: true,
        map: true,
        circular: '{"a":1,"self":Circular}',
        sharedNotCircular: '{"a":{"x":1},"b":{"x":1}}',
        regexp: true,
        boxed: true,
        error: true,
        bytes: true,
        boxedSymbol: true,
        boxedBigInt: true,
      },
    );
  });

  it('encodes values exactly as their stored JSON round-trip does (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
    for (const text of ["-0", "1e400", '{"a":-0}']) {
      const raw: unknown = JSON.parse(text);
      assert.strictEqual(canonicalJson(raw), canonicalJson(JSON.parse(JSON.stringify(raw))));
    }
  });
});
