// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, cross-reference stream dictionary): the dictionary
// shall contain /Type /XRef, /Size, and /W; a dictionary with no /Size
// is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (xref: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [] /Count 0 >>
endobj
3 0 obj
<< ${xref} >>
stream
endstream
endobj
startxref
0
%%EOF
`,
  );

describe("scanner PDF cross-reference stream without /Size (PDF cross-reference stream dictionary: /Size is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /XRef /Length 0 /W [1 4 0] /Size 4 /Root 1 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Size 4 /Type /XRef /Length 0 /W [1 4 0] /Root 1 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /XRef /Length 0 /W [1 4 0] /Size 4 /Prev 0 /Root 1 0 R"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /XRef /Length 0 /W [1 4 0] /Root 1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/W [1 4 0] /Type /XRef /Length 0 /Root 1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /XRef /Length 0 /Prev 0 /W [1 4 0] /Root 1 0 R"))).toBeNull();
  });
});
