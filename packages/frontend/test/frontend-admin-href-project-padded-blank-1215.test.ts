// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminHref } from "../src/screens/admin/projects.ts";

describe("admin link project spelling", () => {
  it("opens a padded project the same as an ordinary one", () => {
    expect(adminHref(" demo ", "security")).toBe(adminHref("demo", "security"));
    expect(adminHref("demo", "security")).toBe("/admin?project=demo&section=security");
  });

  it("opens no project for a blank project, the same as none", () => {
    expect(adminHref("   ")).toBe(adminHref(null));
    expect(adminHref(null)).toBe("/admin");
    expect(adminHref(null, "fees")).toBe("/admin?section=fees");
  });
});
