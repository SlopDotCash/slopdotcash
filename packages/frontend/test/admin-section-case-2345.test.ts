// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf } from "../src/screens/admin/projects.ts";

describe("administration address section", () => {
  it("opens the section named in capitals or with padding", () => {
    expect(adminAddressOf("/admin?project=engine&section=Security")).toEqual({ project: "engine", view: "AdminSecurity" });
    expect(adminAddressOf("/admin?section=%20FEES%20").view).toBe("AdminFees");
    expect(adminAddressOf("/admin?project=engine&section=Skills").view).toBe("AdminSkills");
    expect(adminAddressOf("/admin?project=engine&section=%20").view).toBe("AdminOverview");
  });

  it("still opens an ordinary section and leaves an unknown one on the overview", () => {
    expect(adminAddressOf("/admin?project=engine&section=settings")).toEqual({ project: "engine", view: "AdminSettings" });
    expect(adminAddressOf("/admin?project=engine").view).toBe("AdminOverview");
  });
});
