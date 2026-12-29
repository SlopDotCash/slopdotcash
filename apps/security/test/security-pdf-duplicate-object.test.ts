// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const enc = (text: string) => new TextEncoder().encode(text);
const catalog = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
const pages = "2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
const tail = "xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Root 1 0 R >>\nstartxref\n0\n%%EOF\n";

describe('pdf duplicate indirect object (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits one definition per object identity, a different generation, and an incremental-update redefinition", () => {
    expect(wellFormedImage("a.pdf", enc(`%PDF-1.4\n${catalog}${pages}${tail}`))).toBe("pdf");
    expect(wellFormedImage("a.pdf", enc(`%PDF-1.4\n${catalog}${pages}1 1 obj\n<< /Type /Catalog >>\nendobj\n${tail}`))).toBe("pdf");
    expect(wellFormedImage("a.pdf", enc(`%PDF-1.4\n${catalog}${pages}${tail}${catalog}${tail}`))).toBe("pdf");
  });

  it("refuses a second definition of the same object in one body section", () => {
    expect(wellFormedImage("a.pdf", enc(`%PDF-1.4\n${catalog}${pages}${catalog}${tail}`))).toBeNull();
    expect(wellFormedImage("a.pdf", enc(`%PDF-1.4\n${catalog}${pages}01 00 obj\n<< /Type /Catalog >>\nendobj\n${tail}`))).toBeNull();
  });
});
