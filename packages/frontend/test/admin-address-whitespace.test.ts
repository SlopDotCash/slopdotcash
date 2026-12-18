// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf } from "../src/screens/admin/projects.ts";

describe("an administration address with padded parameters", () => {
  it("treats a blank project as no selection and reads a padded section", () => {
    expect(adminAddressOf("/admin?project=%20%20").project).toBeNull();
    expect(adminAddressOf("/admin?project=%20abc%20").project).toBe("abc");
    expect(adminAddressOf("/admin?project=abc&section=%20security%20").view).toBe(adminAddressOf("/admin?project=abc&section=security").view);
  });
});
