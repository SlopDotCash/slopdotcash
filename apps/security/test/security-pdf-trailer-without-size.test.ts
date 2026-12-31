// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, file trailer): the trailer dictionary shall contain
// /Size, the number of entries in the cross-reference table, alongside
// /Root; a trailer with no /Size does not bound the object numbers the file
// may reference, so the file is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (trailer: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\nxref\n0 2\ntrailer\n<< ${trailer} >>\nstartxref\n0\n%%EOF\n`,
  );

describe("scanner PDF trailer without /Size (PDF file trailer: /Size is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Size 2 /Root 1 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Root 1 0 R /Size 2"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Size 2 /Root 1 0 R /Prev 0"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Root 1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Root 1 0 R /Prev 0"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf(""))).toBeNull();
  });
});
