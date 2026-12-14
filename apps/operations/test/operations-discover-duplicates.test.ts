// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { discover } from "../src/release/record/agg.ts";

describe("discover", () => {
  it("lists each project, disclosure, and cycle once when a listing repeats it", async () => {
    const fetchJson = (url: string): Promise<unknown> => Promise.resolve((() => {
      if (url.includes("/api/v1/projects")) return { projects: [{ id: "feed" }, { id: "feed" }, { id: "eliza" }] };
      if (url.includes("contents/disclosures")) return [{ type: "file", name: "a.json" }, { type: "file", name: "a.json" }, { type: "file", name: "b.json" }];
      if (url.includes("contents/cycles?")) return [{ type: "dir", name: "feed" }, { type: "dir", name: "feed" }];
      if (url.includes("contents/cycles/feed?")) return [{ type: "dir", name: "2026-12" }, { type: "dir", name: "2026-12" }];
      if (url.includes("contents/cycles/feed/2026-12")) return [{ type: "file", name: "proposal.json" }];
      return [];
    })());
    await expect(discover(fetchJson)).resolves.toEqual({
      projects: ["eliza", "feed"],
      projectSource: "registry",
      disclosures: ["a.json", "b.json"],
      cycles: [{ projectId: "feed", month: "2026-12", files: ["proposal.json"] }],
    });
  });
});
