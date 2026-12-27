// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (object: number | string, generation: number): Uint8Array =>
  new TextEncoder().encode(`%PDF-1.7\n${object} ${generation} obj\n<< /Root 1 0 R >>\nendobj\nstartxref\n0\n%%EOF\n`);

describe("PDF indirect object identifier", () => {
  it.each([
    ["object 1 generation 0", pdf(1, 0), "pdf"],
    ["object 1 generation 65535 (maximum)", pdf(1, 65535), "pdf"],
    ["object 2 generation 1", pdf(2, 1), "pdf"],
    ["object number 0", pdf(0, 0), null],
    ["object number 000", pdf("000", 0), null],
    ["generation 65536", pdf(1, 65536), null],
    ["generation 999999999", pdf(1, 999999999), null],
    ["object 0 generation 65536", pdf(0, 65536), null],
  ])("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.pdf", bytes)).toBe(want);
  });
});
