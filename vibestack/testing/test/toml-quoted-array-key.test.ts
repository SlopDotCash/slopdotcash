import { describe, expect, it } from "vitest";
import { parseTomlStringArray } from "../../util.ts";

describe("parseTomlStringArray", () => {
  it("a quoted TOML key still names its string array", () => {
    expect(parseTomlStringArray('[workspace]\n"members" = ["crates/a", "crates/b"]\n', /^\[workspace\]/, "members"))
      .toEqual(["crates/a", "crates/b"]);
    expect(parseTomlStringArray("[workspace]\n'members' = [\"crates/a\"]\n", /^\[workspace\]/, "members"))
      .toEqual(["crates/a"]);
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a"]\n', /^\[workspace\]/, "members"))
      .toEqual(["crates/a"]);
  });
});
