import { describe, expect, it } from "vitest";
import { declaresInterpreter } from "../src/scanner/inspect/magic.ts";
describe("bom shebang", () => {
  it("a byte-order mark does not hide a declared interpreter", () => {
    expect(declaresInterpreter(new Uint8Array([239, 187, 191, 35, 33, 47]))).toBe(true);
    expect(declaresInterpreter(new Uint8Array([35, 33, 47]))).toBe(true);
    expect(declaresInterpreter(new Uint8Array([239, 187, 191]))).toBe(false);
    expect(declaresInterpreter(new Uint8Array([239, 187, 191, 35]))).toBe(false);
  });
});
