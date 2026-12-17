import { describe, expect, it } from "vitest";
import { decodeText } from "../src/scanner/inspect/includes.ts";
describe("decode text late nul", () => {
  it("text carrying a nul byte past the first block does not decode as text", () => {
    const bytes = new Uint8Array(9000).fill(97);
    bytes[8500] = 0;
    expect(decodeText(bytes)).toBeNull();
    expect(decodeText(new TextEncoder().encode("plain text"))).toBe("plain text");
  });
});
