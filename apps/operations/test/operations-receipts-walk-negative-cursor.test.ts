// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { walk } from "../src/release/record/receipts.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("receipts payment walk cursors", () => {
  it(`a negative or unsafe page cursor names no readable payment page (${citation})`, async () => {
    for (const page of [
      { payments: [{ id: "a" }], through: -1, next: null },
      { payments: [{ id: "a" }], through: 9, next: -2 },
      { payments: [{ id: "a" }], through: 2 ** 53, next: null },
      { payments: [{ id: "a" }], through: 9, next: 2 ** 53 },
    ]) {
      const urls: string[] = [];
      const rows = await walk(async (url) => {
        urls.push(url);
        return page;
      }, "https://example.test/payments");
      expect(rows).toBeNull();
      expect(urls).toEqual(["https://example.test/payments"]);
    }
  });

  it(`non-negative safe cursors still page through every payment (${citation})`, async () => {
    const pages: Record<string, unknown> = {
      "https://example.test/payments": { payments: [{ id: "a" }], through: 9, next: 2 },
      "https://example.test/payments?after=2&through=9": { payments: [{ id: "b" }], through: 9, next: null },
    };
    const rows = await walk(async (url) => pages[url], "https://example.test/payments");
    expect(rows).toEqual([{ id: "a" }, { id: "b" }]);
  });
});
