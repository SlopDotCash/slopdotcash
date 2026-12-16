import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonicalJson unencodable values", () => {
  it('a circular or bigint value encodes without throwing (spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable")', () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    const shared = { x: 1 };
    assert.deepStrictEqual(
      {
        circular: canonicalJson(circular),
        bigintEntry: canonicalJson({ a: 1, n: 1n }),
        bigintTop: canonicalJson(1n),
        sharedTwice: canonicalJson({ left: shared, right: shared }),
      },
      {
        circular: '{"a":1}',
        bigintEntry: '{"a":1}',
        bigintTop: "undefined",
        sharedTwice: '{"left":{"x":1},"right":{"x":1}}',
      },
    );
  });
});
