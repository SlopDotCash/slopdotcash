import { describe, expect, it } from "vitest";
import { parseInitArgs } from "../commands.ts";

describe("parseInitArgs duplicate flags", () => {
  it("refuses conflicting --lang and --mode values", () => {
    expect(() => parseInitArgs(["--lang", "rust", "--lang", "ts"])).toThrow(/--lang given twice/);
    expect(() => parseInitArgs(["--mode", "vibelang", "--mode=specs-only"])).toThrow(/--mode given twice/);
    expect(parseInitArgs(["--lang", "rust", "--lang=rust"]).options.lang).toBe("rust");
    expect(parseInitArgs(["--mode", "specs-only", "--mode", "specs-only"]).options.mode).toBe("specs-only");
  });
});
