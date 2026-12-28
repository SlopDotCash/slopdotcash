import { expect, it } from "vitest";
import { deepEqual } from "../plain-properties.ts";

it("a set of records is equal only when every record matches a distinct one", () => {
  expect(deepEqual(new Set([{ id: 1 }, { id: 1 }]), new Set([{ id: 1 }, { id: 2 }]))).toBe(false);
  expect(deepEqual(new Set([{ id: 2 }, { id: 1 }]), new Set([{ id: 1 }, { id: 2 }]))).toBe(true);
  expect(deepEqual(new Set([{ id: 1 }, { id: 2 }]), new Set([{ id: 1 }, { id: 1 }]))).toBe(false);
});
