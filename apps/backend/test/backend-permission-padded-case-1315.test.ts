import { describe, expect, it } from "vitest";
import { classifyAccessHeader, grantsAuthority, knownPermission } from "../src/authority/accessHeaders.ts";

describe("permission spelling reading", () => {
  it("reads a padded or capitalised permission as that permission", () => {
    expect(knownPermission("admin")).toBe(true);
    expect(knownPermission(" Admin ")).toBe(true);
    expect(knownPermission("WRITE")).toBe(true);
    expect(knownPermission("owner")).toBe(false);
    expect(grantsAuthority({ kind: "read", installation: "installed", permission: " Admin ", role: { kind: "none" } })).toBe(true);
    expect(grantsAuthority({ kind: "read", installation: "installed", permission: "read", role: { kind: "none" } })).toBe(false);
    expect(classifyAccessHeader(
      "installation,installationId,permission,roleName",
      { kind: "text", value: "installed" },
      { kind: "id", value: 7 },
      { kind: "text", value: " Write " },
      { kind: "none" },
    )).toEqual({ kind: "installed", id: 7, permission: "write", role: { kind: "none" } });
  });
});
