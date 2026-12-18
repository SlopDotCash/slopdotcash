
import { describe, expect, it } from "vitest";
import { raw, rest } from "../src/testing/github/rest.ts";
describe("github rest malformed percent", () => {
  it("a malformed percent in the repository name is a 404, not a throw", () => {
    const ctx = {
      world: { findRepo: () => undefined, movedRepo: () => undefined },
      method: "GET",
      url: new URL("http://example.test/repos/%zz/repo"),
    };
    expect((rest(ctx as never) as Response).status).toBe(404);
    const world = { findRepo: () => undefined };
    expect(raw(world as never, new URL("http://example.test/%zz/repo/main/file.txt")).status).toBe(404);
  });
});
