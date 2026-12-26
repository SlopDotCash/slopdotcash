// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const box = (type: string, body: number[]): number[] => {
  const size = 8 + body.length;
  return [(size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...asc(type), ...body];
};
const u32 = (n: number): number[] => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const ftyp = box("ftyp", [...asc("isom"), 0, 0, 2, 0, ...asc("isom")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mdat = box("mdat", [1, 2, 3]);
// tfra: FullBox header, track_ID, reserved/length-size word, number_of_entry,
// then entries of time + moof_offset (32-bit in version 0, 64-bit in
// version 1) plus traf/trun/sample numbers at their declared widths.
const tfra = (version = 0, entries = 1, sizes: number[] = [0, 0, 0], extra = 0): number[] => {
  const per = (version === 1 ? 16 : 8) + sizes.reduce((sum, size) => sum + size + 1, 0);
  return box("tfra", [
    version, 0, 0, 0, ...u32(1), ...u32(((sizes[0] ?? 0) << 4) | ((sizes[1] ?? 0) << 2) | (sizes[2] ?? 0)),
    ...u32(entries), ...new Array<number>(entries * per + extra).fill(0),
  ]);
};
const mfro = (mfraSize: number, version = 0): number[] => box("mfro", [version, 0, 0, 0, ...u32(mfraSize)]);
// An mfra holding the given children plus a final mfro naming the mfra size.
const mfra = (children: number[][]): number[] => {
  const total = 8 + children.reduce((sum, child) => sum + child.length, 0) + 16;
  return box("mfra", [...children.flat(), ...mfro(total)]);
};
const mp4 = (tail: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...moov, ...mdat, ...(tail ?? [])]);

describe('scanner mp4 mfra body (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its mfra box holds whole tfra entries and a final mfro", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(mfra([tfra(0, 2)])))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(mfra([tfra(1, 1, [1, 0, 3]), tfra(0, 0)])))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(mfra([])))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", tfra(0, 1))))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...mfro(8 + 16 + tfra(0, 1).length), ...tfra(0, 1)])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...tfra(0, 1), ...mfro(999)])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...tfra(0, 1), ...mfro(8 + tfra(0, 1).length + 16, 1)])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...tfra(0, 1), ...box("mfro", [0, 0, 0, 0])])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(mfra([box("free", [0, 0, 0, 0])])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(mfra([tfra(2, 1)])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(mfra([
      box("tfra", [0, 0, 0, 0, ...u32(1), ...u32(0), ...u32(2), ...new Array<number>(11).fill(0)]),
    ])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(mfra([tfra(0, 1, [0, 0, 0], 1)])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...u32(100), ...asc("tfra"), 0, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(box("mfra", [...tfra(0, 1), ...mfro(8 + tfra(0, 1).length + 16 + 3), 1, 2, 3])))).toBeNull();
  });
});
