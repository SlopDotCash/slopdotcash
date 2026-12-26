// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// EBML element with a one-byte vint size (payloads here are all < 127 bytes).
const el = (id: number[], body: number[]): number[] => [...id, 0x80 | body.length, ...body];
const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const webm = (extra: number[]): Uint8Array =>
  new Uint8Array([
    ...el([0x1a, 0x45, 0xdf, 0xa3], [...extra, ...el([0x42, 0x82], asc("webm"))]),
    ...el([0x18, 0x53, 0x80, 0x67], el([0x16, 0x54, 0xae, 0x6b], [0])),
  ]);
const docTypeVersion = (value: number[]): number[] => el([0x42, 0x87], value);
const docTypeReadVersion = (value: number[]): number[] => el([0x42, 0x85], value);

describe('scanner webm doctype version (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webm as media only when its DocType versions are coherent", () => {
    expect(wellFormedImage("a.webm", webm([]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([2])]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([4]), ...docTypeReadVersion([2])]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(docTypeVersion([0])))).toBeNull();
    expect(wellFormedImage("a.webm", webm(docTypeReadVersion([0])))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([3])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([1, 0])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([0]), ...docTypeReadVersion([0])]))).toBeNull();
    // A coherent first pair does not excuse a duplicate version element:
    // each occurs at most once in the EBML header.
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([2]), ...docTypeVersion([0])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([2]), ...docTypeReadVersion([3])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([2]), ...docTypeVersion([2])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([2]), ...docTypeReadVersion([2])]))).toBeNull();
    // An EBML unsigned integer is at most eight octets; wider is malformed
    // even when the padded value itself would be coherent.
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([0, 0, 0, 0, 0, 0, 0, 0, 2]), ...docTypeReadVersion([2])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([2]), ...docTypeReadVersion([0, 0, 0, 0, 0, 0, 0, 0, 2])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([0, 0, 0, 0, 0, 0, 0, 2]), ...docTypeReadVersion([0, 0, 0, 0, 0, 0, 0, 2])]))).toBe("webm");
    // Eight-octet values compare exactly, without JS-number precision loss.
    expect(wellFormedImage("a.webm", webm([...docTypeVersion([0x20, 0, 0, 0, 0, 0, 0, 0]), ...docTypeReadVersion([0x20, 0, 0, 0, 0, 0, 0, 1])]))).toBeNull();
  });
});
