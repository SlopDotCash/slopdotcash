// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, ...body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const head = element([0x1a, 0x45, 0xdf, 0xa3], ...element([0x42, 0x82], ..."webm".split("").map((char) => char.charCodeAt(0))));
const tracks = element([0x16, 0x54, 0xae, 0x6b]);
const seekId = element([0x53, 0xab], 0x15, 0x49, 0xa9, 0x66);
const seekPosition = element([0x53, 0xac], 0);
const seek = (...body: ReadonlyArray<number>): number[] => element([0x4d, 0xbb], ...body);
const seekHead = (...body: ReadonlyArray<number>): number[] => element([0x11, 0x4d, 0x9b, 0x74], ...body);
const webm = (...extra: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], ...tracks, ...extra)]);

describe('scanner WebM SeekHead entries (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when a SeekHead carries a complete Seek entry", () => {
    expect(wellFormedImage("a.webm", webm())).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek(...seekId, ...seekPosition))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...seekHead()))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...element([0xec], 0, 0))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek())))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek(...seekId))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek(...seekPosition))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek(...element([0x53, 0xab]), ...seekPosition))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...seekHead(...seek(...seekId, ...element([0x53, 0xac])))))).toBeNull();
  });
});
