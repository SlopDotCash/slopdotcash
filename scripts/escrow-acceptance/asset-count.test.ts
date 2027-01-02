import { expect, test } from "bun:test";
import { assertAtMostTenAssets } from "./shared";

test("an eleventh acceptance asset is refused before any vault is funded", () => {
  expect(() => assertAtMostTenAssets(10)).not.toThrow();
  expect(() => assertAtMostTenAssets(11)).toThrow(
    "lists 11 assets; at most ten assets per run",
  );
});
