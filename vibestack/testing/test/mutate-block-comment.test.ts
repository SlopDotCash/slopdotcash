import { describe, expect, it } from "vitest";
import { extractConjunctSpans } from "../../mutate.ts";

const spans = (body: string) =>
  extractConjunctSpans(body, { start: 0, end: body.length }).map((span) => span.text);

describe("extractConjunctSpans", () => {
  it("does not split a guard at an `and` inside a block comment", () => {
    expect(spans("a and /* and b */ and c")).toEqual(["a", "c"]);
    expect(spans("a /* ) */ and c")).toEqual(["a /* ) */", "c"]);
  });

  it("still splits plain, string-carrying and parenthesised conjuncts", () => {
    expect(spans("a and b and c")).toEqual(["a", "b", "c"]);
    expect(spans('a and "x and y" and c')).toEqual(["a", '"x and y"', "c"]);
    expect(spans("a and (b and c)")).toEqual(["a", "(b and c)"]);
  });
});
