// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "@effect/vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const frame = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00];
const scan = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00];

describe('Scanner JPEG frame headers (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a one-frame JPEG as media and quarantines a second frame header instead of treating it as the same image", () => {
    assert.strictEqual(wellFormedImage("assets/photo.jpg", Uint8Array.from([0xff, 0xd8, ...frame, ...scan, 0xff, 0xd9])), "jpeg");
    assert.strictEqual(wellFormedImage("assets/photo.jpg", Uint8Array.from([0xff, 0xd8, ...frame, ...frame, ...scan, 0xff, 0xd9])), null);
    assert.strictEqual(wellFormedImage("assets/photo.jpg", Uint8Array.from([0xff, 0xd8, ...frame, ...scan, ...frame, ...scan, 0xff, 0xd9])), null);
    assert.strictEqual(wellFormedImage("assets/photo.jpg", Uint8Array.from([0xff, 0xd8, ...frame, ...scan, ...scan, 0xff, 0xd9])), "jpeg");
  });
});
