import { describe, expect, it } from "vitest";
import { parsePermissionWrites } from "../src/ready/autoMergeRules.ts";

const review = { userId: 7, login: "ada", state: "APPROVED", commit: "abc" };
const writesFor = (permission: string, id = 7) =>
  parsePermissionWrites({ permission, user: { id } }, review);

describe("auto-merge permission reading", () => {
  it("counts admin, maintain and write as writers", () => {
    for (const permission of ["admin", "maintain", "write"]) {
      expect(writesFor(permission)).toEqual({ ok: true, value: true });
    }
  });

  it("still refuses triage, read, none and another user", () => {
    for (const permission of ["triage", "read", "none"]) {
      expect(writesFor(permission)).toEqual({ ok: true, value: false });
    }
    expect(writesFor("maintain", 8)).toEqual({ ok: true, value: false });
  });
});
