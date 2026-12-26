// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedPdf } from "../src/scanner/inspect/documents.ts";

const enc = (text: string) => new TextEncoder().encode(text);

function pdf(startxref: number | "xref"): Uint8Array {
  const head =
    "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
  const xref = head.length;
  return enc(
    head +
      `xref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \ntrailer\n<< /Root 1 0 R /Size 3 >>\nstartxref\n${startxref === "xref" ? xref : startxref}\n%%EOF\n`,
  );
}

function xrefStreamPdf(startxref: number | "xref"): Uint8Array {
  const head =
    "%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
  const stream = "12345678901234567890";
  return enc(
    head +
      `3 0 obj\n<< /Type /XRef /Root 1 0 R /Size 4 /W [1 4 1] /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\nstartxref\n${startxref === "xref" ? head.length : startxref}\n%%EOF\n`,
  );
}

describe("pdf startxref offset", () => {
  it("accepts a startxref that points at the xref table or xref stream", () => {
    expect(wellFormedPdf(pdf("xref"))).toBe(true);
    expect(wellFormedPdf(xrefStreamPdf("xref"))).toBe(true);
  });

  it("rejects a startxref that points anywhere else", () => {
    const headLength = "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n".length;
    expect(wellFormedPdf(pdf(0))).toBe(false);
    expect(wellFormedPdf(pdf(9))).toBe(false);
    expect(wellFormedPdf(pdf(999999))).toBe(false);
    expect(wellFormedPdf(pdf(headLength + 1))).toBe(false);
    expect(wellFormedPdf(pdf(headLength + 70))).toBe(false);
    expect(wellFormedPdf(xrefStreamPdf(0))).toBe(false);
  });
});
