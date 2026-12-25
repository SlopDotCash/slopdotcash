import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";

describe("repository id spelling reading", () => {
  it("reads a padded or slash-spaced repository id as itself", () => {
    expect(isRepositoryId("owner/repo")).toBe(true);
    expect(isRepositoryId(" owner/repo ")).toBe(true);
    expect(isRepositoryId("owner / repo")).toBe(true);
    expect(isRepositoryId("./repo")).toBe(false);
    expect(isRepositoryId("owner/..")).toBe(false);
    expect(isRepositoryId("owner")).toBe(false);
    expect(isRepositoryId("owner/repo/extra")).toBe(false);
    expect(isRepositoryId(42)).toBe(false);
  });
});
