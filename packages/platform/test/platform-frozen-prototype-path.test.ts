// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { expect, it } from "vitest";
import { frozenCopy } from "../src/testing/frozen.ts";

it(`refuses a frozen copy path that only names an Object.prototype member (spec/operations/release.md, "Every required check binds the same source and built artifact")`, () => {
  for (const path of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
    expect(() => frozenCopy([path])).toThrow(`${path} is not a frozen file`);
  }
});
