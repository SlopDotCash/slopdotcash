// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, object streams): an object stream dictionary shall
// contain /Type /ObjStm, /N (number of compressed objects) and /First (byte
// offset of the first compressed object); an object stream missing /First or
// /N cannot be read, so the file is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (object: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${object}xref\n0 3\ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
  );
const streamObject = (dict: string, data: string): string => `2 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`;
const objStm = (extra: string): Uint8Array => pdf(streamObject(`/Type /ObjStm ${extra}`, "3 0 /A"));

describe("scanner PDF object stream without /First and /N (PDF object streams: /N and /First are required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", objStm("/N 1 /First 4"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", objStm("/First 4 /N 1"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf(streamObject("", "3 0 /A")))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf(""))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", objStm("/N 1"))).toBeNull();
    expect(wellFormedImage("a.pdf", objStm("/First 4"))).toBeNull();
    expect(wellFormedImage("a.pdf", objStm(""))).toBeNull();
  });
});
