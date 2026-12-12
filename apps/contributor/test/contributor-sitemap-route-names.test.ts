// spec/contributor/publication.md, "The sitemap lists every fixed indexed page, each listed project and each published cycle, and no private route"
import { describe, expect, it } from "vitest";
import { sitemapFile } from "../src/site/sitemap.vibe";

const registry = (slug: string) => ({ projects: [{ id: "demo", slug, listed: true, minorUnits: 0 }] }) as never;
const index = (projectId: string, cycleId: string) => ({ generatedAt: "2026-12-13T00:00:00.000Z", cycles: [{ projectId, cycleId, settledAt: "2026-12-01T00:00:00.000Z" }] }) as never;

describe("contributor sitemap route names", () => {
  it("refuses a project slug that is not a project name", () => {
    for (const slug of ["../private", "Demo", "demo/x", "-demo", "demo-", "demo--x", "", "demo_x"]) {
      expect(() => sitemapFile(registry(slug), index("demo", "2026-12")), slug).toThrow();
    }
  });

  it("refuses a cycle entry that does not name a project cycle", () => {
    expect(() => sitemapFile(registry("demo"), index("../private", "2026-12"))).toThrow();
    expect(() => sitemapFile(registry("demo"), index("demo", "2026-13"))).toThrow();
    expect(() => sitemapFile(registry("demo"), index("demo", "2026-12"))).not.toThrow();
  });
});
