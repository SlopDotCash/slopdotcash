// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, object stream dictionary): the dictionary shall
// contain /Type /ObjStm with /N and /First; a stream dictionary with
// /First but no /ObjStm type is not a complete PDF.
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

describe("scanner PDF object stream without /Type /ObjStm (PDF object stream dictionary: /Type /ObjStm is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /ObjStm /Length 0 /N 0 /First 0 /Root 1 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Length 0 /N 0 /First 0 /Type /ObjStm /Root 1 0 R"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("/Type /ObjStm /Length 0 /N 0 /First 0 /Extends 4 0 R /Root 1 0 R"))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", pdf("/Length 0 /N 0 /First 0 /Root 1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/First 0 /Length 0 /N 0 /Root 1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Length 0 /First 0 /N 0 /Root 1 0 R"))).toBeNull();
  });
});
