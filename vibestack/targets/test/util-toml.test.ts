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
});

describe("parseTomlStringArray quoted key", () => {
  it("reads members written under a quoted TOML key", () => {
    expect(parseTomlStringArray('[workspace]\n"members" = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray("[workspace]\n'members' = ['crates/b']", workspace, "members")).toEqual(["crates/b"]);
  });
});
