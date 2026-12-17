import { describe, expect, it } from "vitest";
import { codeDirOf } from "../../util.ts";

describe("codeDirOf", () => {
  it("strips repeated ./ prefixes", () => {
    expect(codeDirOf("././src/index.ts", ["src"])).toBe("src");
  });
  it("still handles a single ./ prefix", () => {
    expect(codeDirOf("./src/index.ts", ["src"])).toBe("src");
  });
});
