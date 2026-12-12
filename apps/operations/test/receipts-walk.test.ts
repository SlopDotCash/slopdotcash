import { describe, expect, it } from "vitest";
import { walk } from "../src/release/record/receipts.ts";

describe("receipt pagination walk", () => {
  it(`refuses a cursor that does not advance instead of refetching one page (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")`, async () => {
    let fetches = 0;
    const fetchJson = () => {
      fetches += 1;
      return Promise.resolve({ payments: [{ id: "a" }], next: 5, through: 100 });
    };
    await expect(walk(fetchJson, "https://example.test/vault-payments")).resolves.toBeNull();
    expect(fetches).toBe(2);
  });

  it(`refuses a backwards cursor and a changing through snapshot (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")`, async () => {
    const pages = [
      { payments: [], next: 5, through: 100 },
      { payments: [], next: 3, through: 100 },
    ];
    await expect(walk(() => Promise.resolve(pages.shift()), "https://example.test/vault-payments")).resolves.toBeNull();
    const shifting = [
      { payments: [], next: 5, through: 100 },
      { payments: [], next: null, through: 101 },
    ];
    await expect(walk(() => Promise.resolve(shifting.shift()), "https://example.test/vault-payments")).resolves.toBeNull();
  });

  it(`walks a stable advancing cursor to the end (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")`, async () => {
    const pages = [
      { payments: [{ id: "a" }], next: 5, through: 100 },
      { payments: [{ id: "b" }], next: 9, through: 100 },
      { payments: [{ id: "c" }], next: null, through: 100 },
    ];
    await expect(walk(() => Promise.resolve(pages.shift()), "https://example.test/vault-payments")).resolves.toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
  });
});
