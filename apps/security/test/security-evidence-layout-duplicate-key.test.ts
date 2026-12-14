// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { describe, expect, it } from "vitest";
import { storedLayout } from "../src/evidence/layout.ts";

const size = 8 * 1024 * 1024 + 1;
const sha256 = "a".repeat(64);
const part = (index: number, sizeBytes: number) => `{"index":${index},"sha256":"${sha256}","sizeBytes":${sizeBytes}}`;

describe("stored evidence chunk layout", () => {
  it("refuses a stored layout naming one chunk field twice", () => {
    expect(storedLayout(`[${part(0, 8388608)},${part(1, 1)}]`, size)).toHaveLength(2);
    expect(storedLayout(`[{"index":0,"index":0,"sha256":"${sha256}","sizeBytes":8388608},${part(1, 1)}]`, size)).toBeUndefined();
    expect(storedLayout(`[{"index":0,"\\u0069ndex":0,"sha256":"${sha256}","sizeBytes":8388608},${part(1, 1)}]`, size)).toBeUndefined();
    expect(storedLayout(null, size)).toBeNull();
  });
});
