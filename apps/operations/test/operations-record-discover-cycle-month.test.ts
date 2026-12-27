// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { discover } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const dir = (name: string) => ({ type: "dir", name });
const file = (name: string) => ({ type: "file", name });

async function monthsOf(monthDirs: ReadonlyArray<string>): Promise<ReadonlyArray<string>> {
  const fetchJson = async (url: string): Promise<unknown> => {
    if (url === "https://slop.cash/api/v1/projects") return { projects: [{ id: "feed" }] };
    if (url.includes("/contents/disclosures?")) return [];
    if (url.includes("/contents/cycles?")) return [dir("feed")];
    if (url.includes("/contents/cycles/feed?")) return monthDirs.map(dir);
    if (url.includes("/contents/cycles/feed/")) return [file("proposal.json")];
    throw new Error(`unexpected fetch ${url}`);
  };
  const sources = await discover(fetchJson);
  return sources.cycles.map((cycle) => cycle.month);
}

describe(`record discovery cycle months (${citation})`, () => {
  it("discovers a cycle in a real calendar month", async () => {
    await expect(monthsOf(["2026-12"])).resolves.toEqual(["2026-12"]);
    await expect(monthsOf(["2027-01"])).resolves.toEqual(["2027-01"]);
  });

  it("does not discover a cycle in a month the calendar lacks", async () => {
    await expect(monthsOf(["2026-13"])).resolves.toEqual([]);
    await expect(monthsOf(["2026-00"])).resolves.toEqual([]);
    await expect(monthsOf(["2026-99"])).resolves.toEqual([]);
  });

  it("keeps the real month when impossible months sit beside it", async () => {
    await expect(monthsOf(["2026-13", "2026-12", "2026-00"])).resolves.toEqual(["2026-12"]);
  });
});
