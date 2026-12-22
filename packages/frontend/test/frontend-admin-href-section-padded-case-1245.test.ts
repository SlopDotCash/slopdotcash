// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminHref } from "../src/screens/admin/projects.ts";

describe("admin link section spelling", () => {
  it("opens a padded or capitalised section the same as an ordinary one", () => {
    expect(adminHref("demo", " Security " as never)).toBe(adminHref("demo", "security"));
    expect(adminHref("demo", "security")).toBe("/admin?project=demo&section=security");
    expect(adminHref("demo", " Overview " as never)).toBe(adminHref("demo"));
    expect(adminHref("demo")).toBe("/admin?project=demo");
  });

  it("still opens an unknown section as the section named", () => {
    expect(adminHref(null, " Nope " as never)).toBe("/admin?section=nope");
  });
});
