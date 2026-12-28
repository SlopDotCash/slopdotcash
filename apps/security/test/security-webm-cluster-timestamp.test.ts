// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, ...body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const head = element([0x1a, 0x45, 0xdf, 0xa3], ...element([0x42, 0x82], ..."webm".split("").map((char) => char.charCodeAt(0))));
const tracks = element([0x16, 0x54, 0xae, 0x6b]);
const stamp = element([0xe7], 0);
const block = element([0xa3], 0x81, 0, 0, 0x80);
const webm = (...cluster: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], ...tracks, ...element([0x1f, 0x43, 0xb6, 0x75], ...cluster))]);

describe('scanner WebM cluster timestamp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when every Cluster carries its Timestamp element", () => {
    expect(wellFormedImage("a.webm", webm(...stamp, ...block))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...stamp))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...block))).toBeNull();
    expect(wellFormedImage("a.webm", webm())).toBeNull();
    expect(wellFormedImage("a.webm", webm(...element([0xec], 0, 0)))).toBeNull();
  });
});
