import { describe, expect, it } from "vitest";
import { parseTomlStringArray } from "../../util.ts";

describe("parseTomlStringArray section headers", () => {
  it("reads members under a header written with whitespace", () => {
    const cargo = "[ workspace ]\nmembers = [\"crates/a\", \"crates/b\"]\n";
    expect(parseTomlStringArray(cargo, /^\[workspace\]$/i, "members")).toEqual(["crates/a", "crates/b"]);
    const hatch = "[ tool . hatch . build . targets . wheel ]\npackages = [\"src/foo\"]\n";
    expect(parseTomlStringArray(hatch, /^\[tool\.hatch\.build\.targets\.wheel\]$/i, "packages")).toEqual(["src/foo"]);
    const commented = "[ workspace ] # members below\nmembers = [\"crates/a\"]\n";
    expect(parseTomlStringArray(commented, /^\[workspace\]$/i, "members")).toEqual(["crates/a"]);
  });

  it("keeps the normal cases unchanged", () => {
    expect(parseTomlStringArray("[workspace]\nmembers = [\"a\"]\n", /^\[workspace\]$/i, "members")).toEqual(["a"]);
    expect(parseTomlStringArray("[workspace.dependencies]\nfoo = \"1\"\n", /^\[workspace\]$/i, "members")).toEqual([]);
    expect(parseTomlStringArray("[[bin]]\nname = \"x\"\n[workspace]\nmembers = [\"a\"]\n", /^\[workspace\]$/i, "members")).toEqual(["a"]);
  });
});
