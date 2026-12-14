// spec/backend/projects.md, "Authority is one read bound to the acting account and the stored repository"
import { describe, expect, it } from "vitest";
import { classifyAccessHeader } from "../src/authority/accessHeaders.ts";

const installed = (value: number) => classifyAccessHeader(
  "installation,installationId,permission,roleName",
  { kind: "text", value: "installed" }, { kind: "id", value },
  { kind: "text", value: "admin" }, { kind: "none" },
);

describe("classifyAccessHeader", () => {
  it("reads an installed header with a real installation id", () => {
    expect(installed(42)).toEqual({ kind: "installed", id: 42, permission: "admin", role: { kind: "none" } });
  });

  it("does not install or suspend on a malformed id", () => {
    expect(installed(Number.NaN)).toEqual({ kind: "bad-id" });
    expect(installed(1.5)).toEqual({ kind: "bad-id" });
    expect(classifyAccessHeader(
      "installation,installationId", { kind: "text", value: "suspended" },
      { kind: "id", value: -3 }, { kind: "other" }, { kind: "none" },
    )).toEqual({ kind: "bad-id" });
  });
});
