import { describe, expect, it } from "vitest";
import { esmEntryFromExports } from "../src/preview.ts";

describe("esmEntryFromExports", () => {
  it("reads the array form of a package exports field", () => {
    expect(esmEntryFromExports(["./dist/index.js", "./fallback.js"])).toBe("./dist/index.js");
    expect(esmEntryFromExports({ ".": ["./dist/esm.js", "./dist/cjs.js"] })).toBe("./dist/esm.js");
    expect(esmEntryFromExports({ ".": { import: ["./dist/esm.js"] } })).toBe("./dist/esm.js");
    expect(esmEntryFromExports("./index.js")).toBe("./index.js");
    expect(esmEntryFromExports({ ".": { import: "./esm.js", default: "./cjs.js" } })).toBe("./esm.js");
    expect(esmEntryFromExports([])).toBeUndefined();
  });
});
