import { describe, expect, it } from "vitest";
import { extractConjunctSpans } from "../../mutate.ts";

describe("extractConjunctSpans", () => {
  it("does not split at an and inside a block comment", () => {
    const qnt = "a /* x and y ( */ and b";
    const spans = extractConjunctSpans(qnt, { start: 0, end: qnt.length });
    expect(spans.map((span) => span.text)).toEqual(["a /* x and y ( */", "b"]);
  });
  it("still splits a plain guard", () => {
    const qnt = "a and b";
    expect(extractConjunctSpans(qnt, { start: 0, end: qnt.length }).map((span) => span.text)).toEqual(["a", "b"]);
  });
});
