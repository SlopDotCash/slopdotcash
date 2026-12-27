// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (body: string): Uint8Array => new TextEncoder().encode(`%PDF-1.7\n${body}\nstartxref\n0\n%%EOF\n`);

describe('scanner PDF delimiters (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PDF as media only when dictionary and array delimiters nest properly", () => {
    expect(wellFormedImage("a.pdf", pdf("1 0 obj\n<< /Root [ 1 0 R ] >>\nendobj"))).toBe("pdf");
    expect(wellFormedImage("a.pdf", pdf("1 0 obj\n<< /Root [ >> ]\nendobj"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("1 0 obj\n[ << /Root ] >>\nendobj"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("1 0 obj\n<< /Type /Catalog >>\nendobj\nxref\n0 1\ntrailer\n<< /Root [ >> ]"))).toBeNull();
    expect(wellFormedImage("a.pdf", pdf("1 0 obj\n<< /Type /Catalog >>\nendobj\nxref\n0 1\ntrailer\n>>"))).toBeNull();
  });
});
