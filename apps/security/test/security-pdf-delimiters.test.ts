// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pdf = (object: string, trailer = "<< /Root 1 0 R /Size 1 >>"): Uint8Array =>
  new TextEncoder().encode(`%PDF-1.7\n1 0 obj\n${object}\nendobj\nxref\n0 1\n0000000000 65535 f \ntrailer\n${trailer}\nstartxref\n9\n%%EOF\n`);

describe("PDF dictionary and array delimiters", () => {
  it.each([
    ["dict with array value", pdf("<< /Type /Catalog /Pages [2 0 R] >>"), "pdf"],
    ["array holding a dict", pdf("<< /Type /Catalog /Kids [<< /Type /Page >>] >>"), "pdf"],
    ["nested dicts", pdf("<< /Type /Catalog /ViewerPreferences << /HideToolbar true >> >>"), "pdf"],
    ["plain integer object", pdf("12"), "pdf"],
    ["array closed by dict end, dict by bracket", pdf("<< /Type /Catalog /Pages [2 0 R >> ]"), null],
    ["dict closed by bracket, array by dict end", pdf("[ << /Type /Catalog ] >>"), null],
    ["trailer array and dict crossed", pdf("<< /Type /Catalog >>", "<< /Root 1 0 R /ID [ <abcd> >> ]"), null],
    ["trailer is not a dictionary", pdf("<< /Type /Catalog >>", "/Root"), null],
    ["trailer dict closed by a bracket", pdf("<< /Type /Catalog >>", "<< /Root 1 0 R ]"), null],
    ["unclosed array in dict", pdf("<< /Type /Catalog /Pages [2 0 R >>"), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.pdf", bytes)).toBe(want);
  });
});
