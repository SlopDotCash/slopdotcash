// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function pdf(catalog: string, root: string): Uint8Array {
  return new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n<< ${catalog} >>\nendobj\nxref\n0 1\n0000000000 65535 f \ntrailer\n<< /Root ${root} /Size 2 >>\nstartxref\n9\n%%EOF\n`,
  );
}

describe("security pdf root catalog", () => {
  it("accepts a PDF whose trailer Root resolves to its catalog", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R", "1 0 R"))).toBe("pdf");
  });

  it("rejects a PDF whose Root does not resolve to a catalog", () => {
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog /Pages 2 0 R", "9 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Pages /Kids [] /Count 0", "1 0 R"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("/Type /Catalog", "/Catalog"))).toBeNull();
    expect(
      wellFormedImage("a.pdf", new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Root 1 0 R >>\nendobj\nstartxref\n9\n%%EOF\n")),
    ).toBeNull();
  });
});
