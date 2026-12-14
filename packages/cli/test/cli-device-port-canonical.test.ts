// spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"
import { describe, expect, it } from "vitest";
import { parsePort } from "../src/commands/device.ts";

const citation = `spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"`

describe("parsePort", () => {
  it(`reads a device port only in canonical decimal form (${citation})`, () => {
    expect([undefined, "5173", "1", "65535", "05173", "0", "65536", "-1", "1e3", "0x10", ""].map((value) => parsePort(value))).toEqual([5173, 5173, 1, 65535, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  })
})
