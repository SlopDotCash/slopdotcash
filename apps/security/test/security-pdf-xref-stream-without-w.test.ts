// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PDF, cross-reference streams): a cross-reference stream
// dictionary shall contain /Type /XRef, /Size and /W, the byte widths of
// the fields in each entry; a stream missing /W or /Size cannot be read,
// so the file is not a complete PDF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (object: string): Uint8Array =>
  new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${object}xref\n0 3\ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
  );
const streamObject = (dict: string, data: string): string => `2 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`;
const xrefStream = (extra: string): Uint8Array => pdf(streamObject(`/Type /XRef ${extra} /Root 1 0 R`, "abcd"));

describe("scanner PDF cross-reference stream without /W and /Size (PDF cross-reference streams: /W and /Size are required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.pdf", xrefStream("/Size 3 /W [1 2 1]"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", xrefStream("/W [1 2 1] /Size 3"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf(streamObject("", "abcd")))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf(""))).toBe("pdf");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.pdf", xrefStream("/Size 3"))).toBeNull();
    expect(wellFormedImage("a.pdf", xrefStream("/W [1 2 1]"))).toBeNull();
    expect(wellFormedImage("a.pdf", xrefStream(""))).toBeNull();
  });
});
