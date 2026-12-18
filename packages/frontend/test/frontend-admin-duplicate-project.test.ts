import { describe, expect, it } from "vitest";
import { adminProjectsOf } from "../src/screens/admin/projects.ts";
describe("admin duplicate project", () => {
  it("a project listed twice shows once", () => {
    const listed = {
      id: "project",
      status: "active",
      revision: 1,
      manifestSha256: "a".repeat(64),
      updatedAt: "2026-12-18T00:00:00.000Z",
      enforcement: {},
      manifest: { name: "Project", slug: "project", listingTier: "listed", repositories: [{ id: "owner/repo" }], reward: { kind: "monthly-pool" } },
    };
    expect(adminProjectsOf([listed, listed] as never)).toHaveLength(1);
    expect(adminProjectsOf([listed, { ...listed, id: "other" }] as never)).toHaveLength(2);
  });
});
