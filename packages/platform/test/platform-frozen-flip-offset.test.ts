import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { flipByte } from "../src/testing/frozen.ts";
describe("frozen flip offset", () => {
  it("a negative or fractional offset still flips a byte", () => {
    const file = join(mkdtempSync(join(tmpdir(), "slop-frozen-")), "data.bin");
    writeFileSync(file, new Uint8Array([0, 0, 0]));
    flipByte(file, -1);
    expect([...readFileSync(file)]).toEqual([0, 0, 1]);
    flipByte(file, 1.9);
    expect([...readFileSync(file)]).toEqual([0, 1, 1]);
    expect(() => flipByte(file, Number.NaN)).toThrow();
  });
});
