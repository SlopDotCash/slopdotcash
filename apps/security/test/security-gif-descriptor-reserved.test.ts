// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function gif(packed = 0): Uint8Array {
  const header = new Uint8Array(13);
  header.set(new TextEncoder().encode("GIF89a"), 0);
  header[6] = 0x80;
  header[7] = 2;
  header[8] = 0x68;
  header[9] = 1;
  const descriptor = new Uint8Array(10);
  descriptor[0] = 0x2c;
  descriptor[5] = 0x80;
  descriptor[6] = 2;
  descriptor[7] = 0x68;
  descriptor[8] = 1;
  descriptor[9] = packed;
  const localTable = packed & 0x80 ? new Uint8Array(3 * 2 ** ((packed & 0x07) + 1)) : new Uint8Array(0);
  const data: Uint8Array[] = [Uint8Array.of(8)];
  let remaining = 300;
  while (remaining > 0) {
    const size = Math.min(255, remaining);
    const block = new Uint8Array(1 + size).fill(0x55);
    block[0] = size;
    data.push(block);
    remaining -= size;
  }
  data.push(Uint8Array.of(0, 0x3b));
  return joined([header, descriptor, localTable, ...data]);
}

describe('GIF image descriptor reserved bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires descriptor packed bits 3-4 to be zero", () => {
    expect(wellFormedImage("frame.gif", gif(0x00))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(0x40))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(0x80))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(0xc0))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(0x08))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(0x10))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(0x18))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(0x98))).toBeNull();
  });
});
