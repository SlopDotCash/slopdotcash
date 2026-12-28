// spec/security/admission.md, "A compiled file identical to an official release is not an unread file"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";
import { opaqueArtifact } from "../src/scanner/inspect/surfaces.ts";

const dex = new Uint8Array([...new TextEncoder().encode("dex\n035\0"), 0x70, 0, 0, 0]);

describe('scanner DEX magic (spec/security/admission.md, "A compiled file identical to an official release is not an unread file")', () => {
  it("treats Android DEX bytecode as a compiled file whatever its name", () => {
    expect(binaryMagic(dex)).toBe(true);
    expect(opaqueArtifact("classes.dex", dex)).toBe(true);
    expect(opaqueArtifact("payload", dex)).toBe(true);
    expect(binaryMagic(new TextEncoder().encode("dex\nnot bytecode"))).toBe(false);
    expect(binaryMagic(new TextEncoder().encode("dex\n035"))).toBe(false);
  });
});
