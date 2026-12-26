// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function subBlocks(payload: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  for (let offset = 0; offset < payload.length; offset += 255) {
    const block = payload.subarray(offset, offset + 255);
    parts.push(Uint8Array.from([block.length]), block);
  }
  parts.push(Uint8Array.from([0]));
  return joined(parts);
}

function frame(payloadBytes: number): Uint8Array {
  const descriptor = new Uint8Array(10);
  const view = new DataView(descriptor.buffer);
  descriptor[0] = 44;
  view.setUint16(5, 320, true);
  view.setUint16(7, 180, true);
  const payload = new Uint8Array(payloadBytes).map((_, index) => (index * 37) % 251);
  return joined([descriptor, Uint8Array.from([8]), subBlocks(payload)]);
}

function gif(frames: ReadonlyArray<Uint8Array>): Uint8Array {
  const screen = new Uint8Array(13);
  screen.set(new TextEncoder().encode("GIF89a"));
  const view = new DataView(screen.buffer);
  view.setUint16(6, 320, true);
  view.setUint16(8, 180, true);
  return joined([screen, ...frames, Uint8Array.from([59])]);
}

describe('multi-frame GIF evidence (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accumulates image payload across frames instead of demanding one large frame", () => {
    expect(mediaOf(gif([frame(100), frame(100), frame(100)]), true).kind).toBe(imageKind);
    expect(mediaOf(gif([frame(100), frame(100)]), true).kind).toBe(noKind);
  });
});
