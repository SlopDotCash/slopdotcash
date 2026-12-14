// spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { describe, expect, it } from "vitest";
import { jsonValue } from "../src/solana/bytes.ts";

const citation = `spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"`;

describe("jsonValue", () => {
  it(`refuses a JSON answer naming one field twice (${citation})`, () => {
    expect(jsonValue('{"a":1}')).toEqual({ a: 1 });
    expect(jsonValue('{"a":1,"a":2}')).toBeUndefined();
    expect(jsonValue('{"a":1,"\\u0061":2}')).toBeUndefined();
    expect(jsonValue('{"a":{"b":1,"b":2}}')).toBeUndefined();
    expect(jsonValue('{"a":"\\"a\\":1"}')).toEqual({ a: '"a":1' });
    expect(jsonValue('[{"a":1},{"a":2}]')).toEqual([{ a: 1 }, { a: 2 }]);
  });
});
