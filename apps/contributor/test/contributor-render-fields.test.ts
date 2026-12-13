// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { IDENTITY_RECORD, validateIdentityRecord } from "../src/client/identity/record.schema.ts";
import { isRepositoryId } from "../src/render/fields.ts";

describe("isRepositoryId", () => {
  it("accepts valid owner/repo identifiers", () => {
    expect(isRepositoryId("SlopDotCash/slopdotcash")).toBe(true);
    expect(isRepositoryId("acme/widget.js")).toBe(true);
    expect(isRepositoryId("my_org/my-repo.v2")).toBe(true);
  });

  it("rejects dot path-traversal segments", () => {
    expect(isRepositoryId("../..")).toBe(false);
    expect(isRepositoryId("./.")).toBe(false);
    expect(isRepositoryId("owner/..")).toBe(false);
    expect(isRepositoryId("owner/.")).toBe(false);
    expect(isRepositoryId("../repo")).toBe(false);
    expect(isRepositoryId("./repo")).toBe(false);
  });
});

describe("validateIdentityRecord", () => {
  it("accepts the exact identifiers in any key order and still refuses a changed one", () => {
    const reordered = {
      ...IDENTITY_RECORD,
      identifiers: Object.fromEntries(Object.entries(IDENTITY_RECORD.identifiers).reverse()),
    };
    expect(validateIdentityRecord(reordered).kind).toBe("valid");
    const changed = {
      ...IDENTITY_RECORD,
      identifiers: { ...IDENTITY_RECORD.identifiers, localRunState: { legacy: "gitarmy", slop: "other" } },
    };
    expect(validateIdentityRecord(changed).kind).toBe("invalid");
  });
});
