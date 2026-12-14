// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function extension(label: number, firstBlock: Uint8Array): Uint8Array {
  return joined([Uint8Array.of(0x21, label, firstBlock.length), firstBlock, Uint8Array.of(0)]);
}

function graphicControl(packed: number, blockSize = 4): Uint8Array {
  const firstBlock = new Uint8Array(blockSize);
  if (blockSize > 0) firstBlock[0] = packed;
  if (blockSize > 1) firstBlock[1] = 10;
  return extension(0xf9, firstBlock);
}

function gif(pre: Uint8Array = new Uint8Array(0)): Uint8Array {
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
  const data = Uint8Array.of(8, 4, 0x55, 0x55, 0x55, 0x55, 0, 0x3b);
  return joined([header, pre, descriptor, data]);
}

describe('GIF extension structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires graphic-control and application extensions to carry their fixed first blocks", () => {
    expect(wellFormedImage("frame.gif", gif())).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x00)))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x1c)))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(extension(0xff, new TextEncoder().encode("NETSCAPE2.0"))))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(extension(0xfe, new TextEncoder().encode("hello"))))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(extension(0x01, new Uint8Array(12))))).toBe("gif");
    expect(wellFormedImage("frame.gif", gif(graphicControl(0xe0)))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x20)))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x80)))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x00, 2)))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(graphicControl(0x00, 5)))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(extension(0xff, new TextEncoder().encode("abc"))))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(extension(0xff, new Uint8Array(12))))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(extension(0x01, new Uint8Array(3))))).toBeNull();
    expect(wellFormedImage("frame.gif", gif(Uint8Array.of(0x21, 0xf9, 4, 0, 10, 0, 0, 1, 0x55, 0)))).toBeNull();
  });
});
