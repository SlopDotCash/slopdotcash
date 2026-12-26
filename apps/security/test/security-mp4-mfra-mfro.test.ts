// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));
const box = (type: string, body: ReadonlyArray<number>): number[] => [...be32(8 + body.length), ...text(type), ...body];
const wideBox = (type: string, body: ReadonlyArray<number>): number[] => [...be32(1), ...text(type), ...be32(0), ...be32(16 + body.length), ...body];

const ftyp = box("ftyp", [...text("isom"), 0, 0, 2, 0, ...text("isom"), ...text("iso6")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mdat = box("mdat", [1, 2, 3]);
const mfro = (mfraSize: number, versionFlags: ReadonlyArray<number> = [0, 0, 0, 0]): number[] => box("mfro", [...versionFlags, ...be32(mfraSize)]);
const tfra = box("tfra", new Array<number>(24).fill(0));
const mp4 = (...tail: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => new Uint8Array([...ftyp, ...moov, ...mdat, ...tail.flat()]);

describe("MP4 movie fragment random access", () => {
  it.each([
    ["no mfra", mp4(), "mp4"],
    ["mfra with tfra and mfro", mp4(box("mfra", [...tfra, ...mfro(8 + tfra.length + 16)])), "mp4"],
    ["mfra with mfro only", mp4(box("mfra", mfro(24))), "mp4"],
    ["wide-size mfra with mfro only", mp4(wideBox("mfra", mfro(32))), "mp4"],
    ["empty mfra", mp4(box("mfra", [])), null],
    ["mfra holding garbage bytes", mp4(box("mfra", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])), null],
    ["mfro mfra_size mismatch", mp4(box("mfra", mfro(999))), null],
    ["mfro version nonzero", mp4(box("mfra", mfro(24, [1, 0, 0, 0]))), null],
    ["mfro not last inside mfra", mp4(box("mfra", [...mfro(8 + 16 + tfra.length), ...tfra])), null],
    ["mfra not the last box", mp4(box("mfra", mfro(24)), box("free", [])), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.mp4", bytes)).toBe(want);
  });
});
