// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf } from "../src/screens/admin/projects.ts";

describe("admin address spelling", () => {
  it("opens a padded or capitalised project and section the same as ordinary ones", () => {
    expect(adminAddressOf("/admin?project=%20demo%20&section=%20Security%20"))
      .toEqual(adminAddressOf("/admin?project=demo&section=security"));
    expect(adminAddressOf("/admin?project=demo&section=security").project).toBe("demo");
  });

  it("reads a blank project as no selection, and an unknown section as another section", () => {
    expect(adminAddressOf("/admin?project=%20%20&section=fees")).toEqual(adminAddressOf("/admin?section=fees"));
    expect(adminAddressOf("/admin?section=%20Nope%20")).toEqual(adminAddressOf("/admin?section=nope"));
  });
});
