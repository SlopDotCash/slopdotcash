// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, page tree node dictionary): the dictionary shall
// contain /Type /Pages with /Kids and /Count; a node with /Kids but no
// /Pages type is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (pages: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< ${pages} >>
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

describe("scanner PDF page tree node without /Type /Pages (PDF page tree node dictionary: /Type /Pages is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [] /Count 0"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Kids [] /Count 0 /Type /Pages"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [] /Count 0 /MediaBox [0 0 612 792]"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Kids [] /Count 0"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Count 0 /Kids []"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Page /Kids [] /Count 0"))).toBeNull();
  });
});
