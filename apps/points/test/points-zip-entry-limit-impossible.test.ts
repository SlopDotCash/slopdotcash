import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";
function zip(): Uint8Array {
  const bytes = new Uint8Array(110);
  const view = new DataView(bytes.buffer);
  const name = new TextEncoder().encode("a.txt");
  view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true);
  view.setUint32(18, 2, true); view.setUint32(22, 2, true); view.setUint16(26, 5, true);
  bytes.set(name, 30); bytes.set([104, 105], 35);
  view.setUint32(37, 0x02014b50, true); view.setUint16(41, 20, true); view.setUint16(43, 20, true);
  view.setUint32(57, 2, true); view.setUint32(61, 2, true); view.setUint16(65, 5, true);
  view.setUint32(75, 0o100644 << 16, true); bytes.set(name, 83);
  view.setUint32(88, 0x06054b50, true); view.setUint16(96, 1, true); view.setUint16(98, 1, true);
  view.setUint32(100, 51, true); view.setUint32(104, 37, true);
  return bytes;
}
describe("zip entry limit", () => {
  it("an impossible limit reads no entry", () => {
    expect(onlyZipEntry(zip(), "a.txt", Number.NaN)).toBeNull();
    expect(onlyZipEntry(zip(), "a.txt", 2.5)).toBeNull();
  });
  it("a whole limit reads its entry", () => {
    expect(onlyZipEntry(zip(), "a.txt", 2)).toEqual(new Uint8Array([104, 105]));
  });
});
