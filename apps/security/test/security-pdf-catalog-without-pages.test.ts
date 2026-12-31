// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, document catalog): the catalog dictionary shall
// contain /Type /Catalog and /Pages, the page tree root; a catalog with
// no /Pages declares a document with no pages, so it is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (catalog: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< ${catalog} >>\nendobj\nxref\n0 2\ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
  );

describe("scanner PDF catalog without /Pages (PDF document catalog: /Pages is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Pages 2 0 R /Type /Catalog"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R /PageMode /UseNone"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /PageMode /UseNone"))).toBeNull();
  });
});
