// spec/backend/projects.md, "Authority is one read bound to the acting account and the stored repository"
import { describe, expect, it } from "vitest";
import { classifyAccessHeader, knownPermission } from "../src/authority/accessHeaders.ts";

describe("permission reading", () => {
  it("reads a padded permission as that permission", () => {
    expect(knownPermission(" write ")).toBe(true);
    expect(knownPermission(" owner ")).toBe(false);
    expect(classifyAccessHeader("installation,installationId,permission,roleName", { kind: "text", value: "installed" }, { kind: "id", value: 7 }, { kind: "text", value: " write " }, { kind: "none" })).toEqual({ kind: "installed", id: 7, permission: "write", role: { kind: "none" } });
  });
});
