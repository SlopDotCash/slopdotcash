// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { discover } from "../src/release/record/agg.ts";

const dir = (name: string) => ({ type: "dir", name });
const file = (name: string) => ({ type: "file", name });

describe("record cycle discovery", () => {
  it("does not discover a cycle in a month that does not exist", async () => {
    const months = ["2026-00", "2026-07", "2026-12", "2026-13", "2026-99", "2027-01"];
    const fetchJson = async (url: string): Promise<unknown> => {
      if (url === "https://slop.cash/api/v1/projects") return { projects: [{ id: "slop" }] };
      if (url.includes("/contents/disclosures?")) return [];
      if (url.includes("/contents/cycles/slop/")) return [file("proposal.json")];
      if (url.includes("/contents/cycles/slop?")) return months.map(dir);
      if (url.includes("/contents/cycles?")) return [dir("slop")];
      throw new Error(`unexpected fetch ${url}`);
    };
    const sources = await discover(fetchJson);
    expect(sources.cycles.map((cycle) => cycle.month)).toEqual(["2026-12", "2027-01"]);
  });
});
