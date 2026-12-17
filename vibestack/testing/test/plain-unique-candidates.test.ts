import { expect, it } from "vitest";
import { collectParsedUnique } from "../plain-properties.ts";

it("keeps parsed candidates that JSON would collapse", () => {
  const candidates = [
    { type: "Set", amount: Number.NaN },
    { type: "Set", amount: null },
    { type: "Set", amount: undefined },
    { type: "Set", amount: 1n },
    { type: "Set", amount: "1" },
    { type: "Set", amount: Number.NaN },
  ];
  expect(collectParsedUnique(candidates, (candidate) => candidate)).toEqual(candidates.slice(0, 5));
});
