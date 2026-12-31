// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, document catalog dictionary): the dictionary shall
// contain /Type /Catalog with /Pages; a catalog with /Pages but no
// /Catalog type is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (catalog: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7
1 0 obj
<< ${catalog} >>
endobj
2 0 obj
<< /Type /Pages /Kids [] /Count 0 >>
endobj
3 0 obj
<< /Length 0 /Root 1 0 R >>
stream
endstream
endobj
startxref
0
%%EOF
`,
  );

describe("scanner PDF document catalog without /Type /Catalog (PDF document catalog dictionary: /Type /Catalog is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Pages 2 0 R /Type /Catalog"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R /Lang (en)"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Pages 2 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Lang (en) /Pages 2 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /Pages 2 0 R"))).toBeNull();
  });
});
