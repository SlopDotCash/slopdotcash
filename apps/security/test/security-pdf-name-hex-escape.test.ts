// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// In a PDF name object a "#" introduces a hexadecimal escape and must be
// followed by exactly two hexadecimal digits (a literal "#" is written
// "#23"); the escaped byte may not be NUL ("#00").
const pdf = (body: string): Uint8Array => new TextEncoder().encode(`%PDF-1.7\n${body}\nstartxref\n0\n%%EOF\n`);
const catalog = (name: string): Uint8Array => pdf(`1 0 obj\n<< /Root /${name} >>\nendobj`);
const objectStream = (inner: string): Uint8Array =>
  pdf(`1 0 obj\n<< /Root 2 0 R >>\nendobj\n2 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Length ${inner.length} >>\nstream\n${inner}\nendstream\nendobj`);

describe('scanner PDF name escapes (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PDF as media only when every name escape is two hexadecimal digits", () => {
    expect(wellFormedImage("a.pdf", catalog("Catalog"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", catalog("Catalo#67"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", catalog("Adobe#20Green"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", catalog("Catalog#zz"))).toBeNull();
    expect(wellFormedImage("a.pdf", catalog("Catalog#2"))).toBeNull();
    expect(wellFormedImage("a.pdf", catalog("Catalog#"))).toBeNull();
    expect(wellFormedImage("a.pdf", catalog("Catalog#00"))).toBeNull();
    expect(wellFormedImage("a.pdf", objectStream("3 0 << /Type /Page >>"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", objectStream("3 0 << /Type /Page#zz"))).toBeNull();
  });
});
