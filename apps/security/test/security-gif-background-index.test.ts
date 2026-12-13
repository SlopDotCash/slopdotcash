// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function gif(packedFields: number, backgroundIndex: number): Uint8Array {
  const screen = new Uint8Array(13);
  screen.set([..."GIF89a"].map((character) => character.charCodeAt(0)), 0);
  screen[6] = 320 & 0xff;
  screen[7] = (320 >> 8) & 0xff;
  screen[8] = 180 & 0xff;
  screen[9] = (180 >> 8) & 0xff;
  screen[10] = packedFields;
  screen[11] = backgroundIndex;
  const tableEntries = packedFields & 0x80 ? 2 ** ((packedFields & 0x07) + 1) : 0;
  const frame = new Uint8Array(10);
  frame[0] = 0x2c;
  frame[5] = 320 & 0xff;
  frame[6] = (320 >> 8) & 0xff;
  frame[7] = 180 & 0xff;
  frame[8] = (180 >> 8) & 0xff;
  const payload = new Uint8Array(300).fill(0x55);
  return concatBytes([
    screen,
    new Uint8Array(tableEntries * 3),
    frame,
    Uint8Array.from([8, 255]),
    payload.subarray(0, 255),
    Uint8Array.from([45]),
    payload.subarray(255),
    Uint8Array.from([0, 0x3b]),
  ]);
}

describe('GIF background color index (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("accepts a background index inside the global color table and refuses one past it", () => {
    expect(wellFormedImage("evidence.gif", gif(0x80, 0))).toBe("gif");
    expect(wellFormedImage("evidence.gif", gif(0x80, 1))).toBe("gif");
    expect(wellFormedImage("evidence.gif", gif(0x87, 255))).toBe("gif");
    expect(wellFormedImage("evidence.gif", gif(0x00, 0))).toBe("gif");
    expect(wellFormedImage("evidence.gif", gif(0x80, 2))).toBeNull();
    expect(wellFormedImage("evidence.gif", gif(0x80, 255))).toBeNull();
    expect(wellFormedImage("evidence.gif", gif(0x81, 4))).toBeNull();
  });
});
