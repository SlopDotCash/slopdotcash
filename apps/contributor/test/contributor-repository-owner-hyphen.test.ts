import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";
describe("repository owner hyphen", () => {
  it("a repository owner does not start or end with a hyphen", () => {
    expect(isRepositoryId("-octo/repo")).toBe(false);
    expect(isRepositoryId("octo-/repo")).toBe(false);
    expect(isRepositoryId("octo/repo")).toBe(true);
    expect(isRepositoryId("oc-to/repo")).toBe(true);
  });
});
