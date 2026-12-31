// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, page tree node): a page tree node dictionary shall
// contain /Type /Pages, /Kids, and /Count, its descendant page count; a
// node with no /Count is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (pages: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< ${pages} >>\nendobj\nxref\n0 3\ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
  );

describe("scanner PDF page tree node without /Count (PDF page tree node: /Count is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [2 0 R] /Count 1"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Count 1 /Kids [2 0 R] /Type /Pages"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [2 0 R] /Count 1 /Parent 1 0 R"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [2 0 R]"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Kids [2 0 R] /Type /Pages"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Parent 1 0 R /Kids [2 0 R]"))).toBeNull();
  });
});
