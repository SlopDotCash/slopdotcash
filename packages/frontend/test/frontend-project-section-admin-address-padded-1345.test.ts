// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf, adminHref, projectSectionOf } from "../src/screens/admin/projects.ts";

describe("administration address recording spelling", () => {
  it("opens a padded view and address the same as ordinary ones", () => {
    expect(projectSectionOf(" AdminSecurity " as never)).toBe("security");
    expect(projectSectionOf("adminskills" as never)).toBe("skills");
    expect(projectSectionOf(" AdminFees " as never)).toBe("overview");
    expect(projectSectionOf(" nope " as never)).toBe("overview");
    expect(adminAddressOf("/admin?project=%20demo%20&section=%20Security%20"))
      .toEqual(adminAddressOf("/admin?project=demo&section=security"));
    expect(adminAddressOf("/admin?project=demo&section=security").project).toBe("demo");
    expect(adminAddressOf("/admin?project=%20%20&section=security").project).toBeNull();
  });

  it("builds a link from padded values the same as from ordinary ones", () => {
    expect(adminHref(" demo ", " Security " as never)).toBe(adminHref("demo", "security"));
    expect(adminHref("demo", "security")).toBe("/admin?project=demo&section=security");
    expect(adminHref("   ", " Overview " as never)).toBe("/admin");
    expect(adminHref(null, " Fees " as never)).toBe("/admin?section=fees");
  });
});
