// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, page object): a page dictionary shall contain
// /Type /Page and /Parent, its parent page tree node; a page with no
// /Parent hangs off no page tree, so it is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (page: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< ${page} >>\nendobj\nxref\n0 3\ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
  );

describe("scanner PDF page without /Parent (PDF page object: /Parent is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /Parent 1 0 R /MediaBox [0 0 612 792]"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Parent 1 0 R /Type /Page /MediaBox [0 0 612 792]"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /Parent 1 0 R /MediaBox [0 0 612 792] /Rotate 0"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Page"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /MediaBox [0 0 612 792]"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /Resources << >> /MediaBox [0 0 612 792]"))).toBeNull();
  });
});
