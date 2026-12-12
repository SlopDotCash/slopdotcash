// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { walk } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`receipts walk (${citation})`, () => {
  it("refuses a later page from a different through snapshot", async () => {
    const fetchJson = async (url: string) => url.includes("after=")
      ? { payments: [{ id: 2 }], through: 99, next: null }
      : { payments: [{ id: 1 }], through: 10, next: 5 };
    expect(await walk(fetchJson, "https://example.test/vault-payments")).toBeNull();
  });

  it("refuses a repeated next cursor instead of paging to the cap", async () => {
    let calls = 0;
    const fetchJson = async () => { calls += 1; return { payments: [{ id: 1 }], through: 10, next: 5 }; };
    expect(await walk(fetchJson, "https://example.test/vault-payments")).toBeNull();
    expect(calls).toBe(2);
  });

  it("still walks pages that keep the snapshot and advance", async () => {
    const fetchJson = async (url: string) => url.includes("after=")
      ? { payments: [{ id: 2 }], through: 10, next: null }
      : { payments: [{ id: 1 }], through: 10, next: 5 };
    expect(await walk(fetchJson, "https://example.test/vault-payments")).toEqual([{ id: 1 }, { id: 2 }]);
  });
});
