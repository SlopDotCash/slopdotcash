import { expect, it } from "vitest";
import { paginateSlice } from "../server.ts";

it("advances the cursor when the page limit is not a finite number", () => {
  const items = ["a", "b", "c"];
  const first = paginateSlice(items, undefined, Number.NaN);
  expect(first.items).toEqual(["a"]);
  expect(first.hasMore).toBe(true);
  expect(first.nextCursor).not.toBe("");
  const second = paginateSlice(items, first.nextCursor, Number.NaN);
  expect(second.items).toEqual(["b"]);
  expect(paginateSlice(items, undefined, Number.POSITIVE_INFINITY).items).toEqual(items);
  expect(paginateSlice(items, undefined, 2.9).items).toEqual(["a", "b"]);
});
