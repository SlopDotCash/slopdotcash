import { describe, expect, it } from "vitest";
import { parseTomlStringArray } from "../../util.ts";

const workspace = /^\[workspace\]$/i;

describe("parseTomlStringArray", () => {
  it("keeps # and ] inside quoted members and still strips trailing comments", () => {
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a#b", "crates/plain"]', workspace, "members")).toEqual(["crates/a#b", "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a]b", "crates/plain"]', workspace, "members")).toEqual(["crates/a]b", "crates/plain"]);
    expect(parseTomlStringArray("[workspace]\nmembers = ['crates/quo\"te', \"crates/plain\"]", workspace, "members")).toEqual(['crates/quo"te', "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = [\n  "crates/a#b",\n  "crates/plain",\n]', workspace, "members")).toEqual(["crates/a#b", "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a", "crates/b"] # comment', workspace, "members")).toEqual(["crates/a", "crates/b"]);
  });

  it("reads a spaced section header and a quoted key", () => {
    expect(parseTomlStringArray('[ workspace ]\n"members" = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray("[workspace]\n'members' = ['crates/b']", workspace, "members")).toEqual(["crates/b"]);
  });

  it("does not swallow the next key's array when the value is not an array", () => {
    expect(parseTomlStringArray('[workspace]\nmembers = "crates/a"\nexclude = ["crates/b"]', workspace, "members")).toEqual([]);
    expect(parseTomlStringArray("[workspace]\nmembers = 3\nexclude = ['crates/b']", workspace, "members")).toEqual([]);
    expect(parseTomlStringArray('[workspace]\nexclude = ["crates/b"]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
  });
});
