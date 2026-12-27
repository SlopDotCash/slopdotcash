// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));
const box = (type: string, body: ReadonlyArray<number>): number[] => [...be32(8 + body.length), ...text(type), ...body];
const wideBox = (type: string, body: ReadonlyArray<number>): number[] => [...be32(1), ...text(type), ...be32(0), ...be32(16 + body.length), ...body];

const ftyp = box("ftyp", [...text("isom"), 0, 0, 2, 0, ...text("isom"), ...text("iso6")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mfhd = box("mfhd", [0, 0, 0, 0, 0, 0, 0, 1]);
const traf = box("traf", box("tfhd", new Array<number>(16).fill(0)));
const mp4 = (moofBody: ReadonlyArray<number>): Uint8Array => new Uint8Array([...ftyp, ...moov, ...box("moof", moofBody), ...box("mdat", [1, 2, 3])]);

describe("MP4 movie fragment header", () => {
  it.each([
    ["moof with mfhd and traf", mp4([...mfhd, ...traf]), "mp4"],
    ["moof with mfhd only", mp4(mfhd), "mp4"],
    ["moof with wide-size mfhd", mp4(wideBox("mfhd", [0, 0, 0, 0, 0, 0, 0, 1])), "mp4"],
    ["no moof, plain mdat", new Uint8Array([...ftyp, ...moov, ...box("mdat", [1])]), "mp4"],
    ["empty moof", mp4([]), null],
    ["empty moof at end of file", new Uint8Array([...ftyp, ...moov, ...box("moof", [])]), null],
    ["moof with mfhd header only at end of file", new Uint8Array([...ftyp, ...moov, ...box("moof", [...be32(8), ...text("mfhd")])]), null],
    ["moof with traf but no mfhd", mp4(traf), null],
    ["mfhd body too short for a sequence number", mp4(box("mfhd", [0, 0, 0, 0])), null],
    ["mfhd size overruns the moof", mp4([...be32(64), ...text("mfhd"), 0, 0, 0, 0, 0, 0, 0, 1]), null],
    ["mfhd after traf", mp4([...traf, ...mfhd]), null],
    ["moof holding garbage bytes", mp4([1, 2, 3, 4]), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.mp4", bytes)).toBe(want);
  });
});
