// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"; spec/settlement/publicRecords.md, "Public vault payments are paged at most 100 per page under a frozen upper bound"
import { describe, expect, it } from "vitest";
import { walk } from "../src/release/record/receipts.ts";

const citation = 'spec/settlement/publicRecords.md, "Public vault payments are paged at most 100 per page under a frozen upper bound"';

function pagesByUrl(pages: Readonly<Record<string, unknown>>) {
  const urls: string[] = [];
  const fetchJson = async (url: string): Promise<unknown> => {
    urls.push(url);
    return pages[url];
  };
  return { fetchJson, urls };
}

describe("receipt payment page walk", () => {
  it(`reads every page under the first frozen bound (${citation})`, async () => {
    const { fetchJson, urls } = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 4, total: 2 },
      "https://example.test/payments?after=4&through=9": { payments: [{ id: "b" }], through: 9, next: null, total: 2 },
    });
    await expect(walk(fetchJson, "https://example.test/payments")).resolves.toEqual([{ id: "a" }, { id: "b" }]);
    expect(urls).toEqual([
      "https://example.test/payments",
      "https://example.test/payments?after=4&through=9",
    ]);
  });

  it(`refuses a later page that moves the frozen bound or the total (${citation})`, async () => {
    const movedBound = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 4, total: 2 },
      "https://example.test/payments?after=4&through=9": { payments: [{ id: "b" }], through: 12, next: null, total: 2 },
    });
    await expect(walk(movedBound.fetchJson, "https://example.test/payments")).resolves.toBeNull();

    const movedTotal = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 4, total: 2 },
      "https://example.test/payments?after=4&through=9": { payments: [{ id: "b" }], through: 9, next: null, total: 3 },
    });
    await expect(walk(movedTotal.fetchJson, "https://example.test/payments")).resolves.toBeNull();
  });

  it(`refuses an incomplete final page instead of publishing partial receipts (${citation})`, async () => {
    const { fetchJson } = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: null, total: 2 },
    });
    await expect(walk(fetchJson, "https://example.test/payments")).resolves.toBeNull();
  });

  it(`refuses a next cursor that does not advance within the bound (${citation})`, async () => {
    const repeated = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 4, total: 3 },
      "https://example.test/payments?after=4&through=9": { payments: [{ id: "b" }], through: 9, next: 4, total: 3 },
    });
    await expect(walk(repeated.fetchJson, "https://example.test/payments")).resolves.toBeNull();
    expect(repeated.urls).toHaveLength(2);

    const beyond = pagesByUrl({
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 10, total: 2 },
    });
    await expect(walk(beyond.fetchJson, "https://example.test/payments")).resolves.toBeNull();
    expect(beyond.urls).toHaveLength(1);
  });
});
