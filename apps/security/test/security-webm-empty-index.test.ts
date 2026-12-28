// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, ...body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const head = element([0x1a, 0x45, 0xdf, 0xa3], ...element([0x42, 0x82], ..."webm".split("").map((char) => char.charCodeAt(0))));
const tracks = element([0x16, 0x54, 0xae, 0x6b]);
const cues = (...body: ReadonlyArray<number>): number[] => element([0x1c, 0x53, 0xbb, 0x6b], ...body);
const chapters = (...body: ReadonlyArray<number>): number[] => element([0x10, 0x43, 0xa7, 0x70], ...body);
const tags = (...body: ReadonlyArray<number>): number[] => element([0x12, 0x54, 0xc3, 0x67], ...body);
const webm = (...extra: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], ...tracks, ...extra)]);

describe('scanner WebM empty index masters (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when Cues, Chapters, and Tags carry their mandatory child", () => {
    expect(wellFormedImage("a.webm", webm(...cues(...element([0xbb], ...element([0xb3], 0)))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...chapters(...element([0x45, 0xb9]))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...tags(...element([0x73, 0x73]))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...cues()))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...element([0xec], 0, 0))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...chapters()))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...tags()))).toBeNull();
  });
});
