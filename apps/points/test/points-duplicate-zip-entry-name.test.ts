import { describe, expect, it } from "vitest";
import { zipEntries } from "../src/ingestion/archive.ts";
function archive(names: string[]): Uint8Array {
  const encoder = new TextEncoder();
  const centrals = names.map((name) => {
    const encoded = encoder.encode(name);
    const record = new Uint8Array(46 + encoded.length);
    const view = new DataView(record.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(28, encoded.length, true);
    record.set(encoded, 46);
    return record;
  });
  const directorySize = centrals.reduce((total, record) => total + record.length, 0);
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(10, names.length, true);
  view.setUint32(12, directorySize, true);
  const bytes = new Uint8Array(directorySize + end.length);
  let offset = 0;
  for (const record of centrals) { bytes.set(record, offset); offset += record.length; }
  bytes.set(end, offset);
  return bytes;
}
describe("duplicate zip entry name", () => {
  it("an archive naming one entry twice is refused", () => {
    expect(() => zipEntries(archive(["a.txt", "a.txt"]))).toThrow("duplicated");
    expect(zipEntries(archive(["a.txt", "b.txt"])).map((entry) => entry.name)).toEqual(["a.txt", "b.txt"]);
  });
});
