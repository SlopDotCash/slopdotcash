// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf } from "../src/screens/admin/projects.ts";
describe("admin address unreadable", () => {
  it("an address no URL reads selects no project, not a throw", () => {
    expect(adminAddressOf("http://[").project).toBeNull();
  });
  it("a readable address still selects its project", () => {
    expect(adminAddressOf("/admin?project=x&section=fees").project).toBe("x");
    expect(adminAddressOf("/admin").project).toBeNull();
  });
});
