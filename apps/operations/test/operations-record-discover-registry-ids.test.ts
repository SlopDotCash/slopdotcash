// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { SOURCES, discover } from "../src/release/record/agg.ts";

describe("discover registry project ids", () => {
  it("publishes each named registry project once, trimmed", async () => {
    const sources = await discover(async (url) =>
      url === SOURCES.registry
        ? { projects: [{ id: "  " }, { id: " eliza " }, { id: "eliza" }, { id: "" }, { id: "slop" }] }
        : [],
    );
    expect(sources.projectSource).toBe("registry");
    expect(sources.projects).toEqual(["eliza", "slop"]);
  });

  it("falls back to the archive when the registry names no project", async () => {
    const sources = await discover(async (url) => {
      if (url === SOURCES.registry) return { projects: [{ id: " " }, { id: "" }] };
      if (url.includes("contents/projects?")) return [{ type: "dir", name: "archived" }];
      return [];
    });
    expect(sources.projectSource).toBe("archive");
    expect(sources.projects).toEqual(["archived"]);
  });
});
