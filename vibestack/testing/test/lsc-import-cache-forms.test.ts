import { describe, expect, it } from "vitest";
import { MAY_HAVE_IMPORT } from "../../lsc-worker.ts";

describe("MAY_HAVE_IMPORT", () => {
  it("sees dynamic, side-effect and reference-directive dependencies", () => {
    expect(MAY_HAVE_IMPORT.test('type T = import("./types").Foo;')).toBe(true);
    expect(MAY_HAVE_IMPORT.test('const m = await import("./dep.js");')).toBe(true);
    expect(MAY_HAVE_IMPORT.test('register(); import "./setup.js";')).toBe(true);
    expect(MAY_HAVE_IMPORT.test('/// <reference path="./types.d.ts" />\nexport const x = 1;')).toBe(true);
    expect(MAY_HAVE_IMPORT.test('import { x } from "./x.js";')).toBe(true);
    expect(MAY_HAVE_IMPORT.test("export const x = 1;")).toBe(false);
  });
});
