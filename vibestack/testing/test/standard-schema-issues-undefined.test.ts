import { describe, expect, it } from "vitest";
import { isStandardValid, type StandardSchemaLike } from "../plain-properties.ts";

const schema = (result: unknown): StandardSchemaLike => ({
  "~standard": { version: 1, vendor: "test", validate: () => result as never },
});

describe("isStandardValid", () => {
  it("accepts a success result carrying undefined issues", () => {
    expect(isStandardValid(schema({ value: 1, issues: undefined }), null)).toEqual({ ok: true, value: 1 });
    expect(isStandardValid(schema({ value: 2 }), null)).toEqual({ ok: true, value: 2 });
  });
  it("rejects a result with issues", () => {
    expect(isStandardValid(schema({ issues: [{ message: "bad" }] }), null)).toEqual({ ok: false });
  });
});
