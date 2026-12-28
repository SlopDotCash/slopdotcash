// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, ...body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const head = element([0x1a, 0x45, 0xdf, 0xa3], ...element([0x42, 0x82], ..."webm".split("").map((char) => char.charCodeAt(0))));
const tracks = element([0x16, 0x54, 0xae, 0x6b]);
const uid = element([0x73, 0xc4], 1);
const timeStart = element([0x91], 0);
const atom = (...body: ReadonlyArray<number>): number[] => element([0xb6], ...body);
const edition = (...body: ReadonlyArray<number>): number[] => element([0x45, 0xb9], ...body);
const chapters = (...body: ReadonlyArray<number>): number[] => element([0x10, 0x43, 0xa7, 0x70], ...body);
const webm = (...extra: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], ...tracks, ...extra)]);

describe('scanner WebM Chapters entries (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when Chapters carries a complete ChapterAtom", () => {
    expect(wellFormedImage("a.webm", webm())).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid, ...timeStart)))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...chapters(...element([0xec], 0), ...edition(...atom(...uid, ...timeStart)))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...chapters()))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...element([0xec], 0, 0))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition())))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom()))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...timeStart)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...element([0x73, 0xc4]), ...timeStart)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid, ...element([0x91]))))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid, ...timeStart), ...element([0x4d, 0x80], 0)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid, ...element([0x73, 0xc4], 2), ...timeStart)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters(...edition(...atom(...uid, ...timeStart, ...element([0x91], 1))))))).toBeNull();
  });
});
