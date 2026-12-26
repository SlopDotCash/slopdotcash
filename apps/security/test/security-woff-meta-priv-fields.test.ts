// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// WOFF: 44-byte header, one 20-byte directory entry (head at 64, comp/orig
// length 4), then 4 table bytes; metadata/private blocks are appended after.
// Header fields metaOffset/metaLength/metaOrigLength (bytes 24..35) and
// privOffset/privLength (bytes 36..43) are all zero when the block is
// absent and all nonzero when it is present.
interface Blocks {
  readonly metaOffset?: number;
  readonly metaLength?: number;
  readonly metaOrigLength?: number;
  readonly privOffset?: number;
  readonly privLength?: number;
  readonly extra?: number;
}
const woff = (blocks: Blocks = {}): Uint8Array => {
  const length = 68 + (blocks.extra ?? 0);
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, length);
  view.setUint16(12, 1);
  view.setUint32(24, blocks.metaOffset ?? 0);
  view.setUint32(28, blocks.metaLength ?? 0);
  view.setUint32(32, blocks.metaOrigLength ?? 0);
  view.setUint32(36, blocks.privOffset ?? 0);
  view.setUint32(40, blocks.privLength ?? 0);
  bytes.set([...'head'].map((char) => char.charCodeAt(0)), 44);
  view.setUint32(48, 64);
  view.setUint32(52, 4);
  view.setUint32(56, 4);
  return bytes;
};

describe('scanner woff metadata/private fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff as media only when its metadata and private header fields agree", () => {
    expect(wellFormedImage("a.woff", woff())).toBe("woff");
    expect(wellFormedImage("a.woff", woff({ metaOffset: 68, metaLength: 4, metaOrigLength: 9, extra: 4 }))).toBe("woff");
    expect(wellFormedImage("a.woff", woff({ privOffset: 68, privLength: 4, extra: 4 }))).toBe("woff");
    expect(wellFormedImage("a.woff", woff({ metaOffset: 68, metaLength: 4, metaOrigLength: 9, privOffset: 72, privLength: 4, extra: 8 }))).toBe("woff");
    expect(wellFormedImage("a.woff", woff({ metaOffset: 68 }))).toBeNull();
    expect(wellFormedImage("a.woff", woff({ metaOrigLength: 9 }))).toBeNull();
    expect(wellFormedImage("a.woff", woff({ metaOffset: 68, metaLength: 4, extra: 4 }))).toBeNull();
    expect(wellFormedImage("a.woff", woff({ privOffset: 68 }))).toBeNull();
  });
});
