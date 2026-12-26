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

// Linearized layout (PDF Reference, Appendix F): the linearization dictionary
// is the first object, the first-page xref trailer ends in a `startxref 0`
// placeholder, and the final startxref points at the first-page xref table.
// /L is the exact file length; /T and the first trailer's /Prev point at the
// main xref table. Offsets are solved by fixed-point iteration.
function linearizedPdf(options: { readonly finalStartxref?: number; readonly lengthDelta?: number; readonly stopAfterFirstPageTrailer?: boolean } = {}): Uint8Array {
  let length = 0;
  let mainXref = 0;
  let firstXref = 0;
  let firstPageEnd = 0;
  for (;;) {
    const header = "%PDF-1.7\n";
    const dictionary = `1 0 obj\n<< /Linearized 1.0 /L ${length + (options.lengthDelta ?? 0)} /H [${firstPageEnd} 0] /O 3 /E ${firstPageEnd} /N 1 /T ${mainXref} >>\nendobj\n`;
    const entries = "0000000000 65535 f \n".repeat(5);
    const firstPage = `xref\n0 5\n${entries}trailer\n<< /Size 5 /Prev ${mainXref} /Root 2 0 R >>\nstartxref\n0\n%%EOF\n`;
    const objects =
      "2 0 obj\n<< /Type /Catalog /Pages 4 0 R >>\nendobj\n" +
      "3 0 obj\n<< /Type /Page /Parent 4 0 R /MediaBox [0 0 612 792] >>\nendobj\n" +
      "4 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n";
    const main = `xref\n0 5\n${entries}trailer\n<< /Size 5 /Root 2 0 R >>\nstartxref\n${options.finalStartxref ?? firstXref}\n%%EOF\n`;
    const text = options.stopAfterFirstPageTrailer === true ? header + dictionary + firstPage : header + dictionary + firstPage + objects + main;
    const next = {
      length: text.length,
      mainXref: header.length + dictionary.length + firstPage.length + objects.length,
      firstXref: header.length + dictionary.length,
      firstPageEnd: header.length + dictionary.length + firstPage.length + objects.length,
    };
    if (next.length === length && next.mainXref === mainXref && next.firstXref === firstXref && next.firstPageEnd === firstPageEnd) return enc(text);
    ({ length, mainXref, firstXref, firstPageEnd } = next);
  }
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

  it("accepts a linearized first-page startxref placeholder and still checks the final offset", () => {
    expect(wellFormedPdf(linearizedPdf())).toBe(true);
    expect(wellFormedPdf(linearizedPdf({ finalStartxref: 0 }))).toBe(false);
    expect(wellFormedPdf(linearizedPdf({ finalStartxref: 9 }))).toBe(false);
    expect(wellFormedPdf(linearizedPdf({ lengthDelta: 7 }))).toBe(false);
    expect(wellFormedPdf(linearizedPdf({ stopAfterFirstPageTrailer: true }))).toBe(false);
  });
});
