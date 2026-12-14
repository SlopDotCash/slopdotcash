// spec/fees/runtime.md, "The preflight refuses an incomplete live configuration"
import { describe, expect, it } from "vitest";
import { duplicateObjectKey } from "../src/runtime/config.vibe";

describe("duplicateObjectKey", () => {
  it("names a key an object spells twice, however it is escaped", () => {
    expect(duplicateObjectKey('{"base":{"perTransaction":"1"},"base":{"perTransaction":"2"}}')).toBe("base");
    expect(duplicateObjectKey('{"base":{"perTransaction":"1","perTransaction":"2"}}')).toBe("perTransaction");
    expect(duplicateObjectKey('{"bas\\u0065":1,"base":2}')).toBe("base");
    expect(duplicateObjectKey('{"base":{"note":"} , \\"base\\": 1"},"ethereum":{}}')).toBeUndefined();
    expect(duplicateObjectKey('{"base":["base","base"],"ethereum":{}}')).toBeUndefined();
    expect(duplicateObjectKey('{"base":{},"ethereum":{}}')).toBeUndefined();
  });
});
