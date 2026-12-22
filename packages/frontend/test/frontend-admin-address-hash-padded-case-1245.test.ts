// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf } from "../src/screens/admin/projects.ts";

describe("admin address fragment spelling", () => {
  it("opens vetting for a padded or capitalised fragment the same as an ordinary one", () => {
    expect(adminAddressOf("/admin?project=demo#%20Admin-Vetting%20"))
      .toEqual(adminAddressOf("/admin?project=demo#admin-vetting"));
    expect(adminAddressOf("/admin?project=demo#ADMIN-VETTING"))
      .toEqual(adminAddressOf("/admin?project=demo#admin-vetting"));
  });

  it("still opens without vetting for an unknown or undecodable fragment", () => {
    expect(adminAddressOf("/admin?project=demo#%20nope%20")).toEqual(adminAddressOf("/admin?project=demo#nope"));
    expect(adminAddressOf("/admin?project=demo#%E0%A4%A")).toEqual(adminAddressOf("/admin?project=demo#nope"));
    expect(adminAddressOf("/admin?project=demo#nope")).not.toEqual(adminAddressOf("/admin?project=demo#admin-vetting"));
  });
});
