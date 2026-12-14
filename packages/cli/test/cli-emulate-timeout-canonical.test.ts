// spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"
import { describe, expect, it } from "vitest";
import { parsePositiveTimeout } from "../src/commands/emulate.ts";

const citation = `spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"`

describe("parsePositiveTimeout", () => {
  it(`reads an emulate timeout only in canonical decimal form (${citation})`, () => {
    expect(["1", "30", " 30 ", "0010", "0", "00", "-5", "1e3", "0x10", ""].map((value) => parsePositiveTimeout(value))).toEqual(["1", "30", "30", undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  })
})
