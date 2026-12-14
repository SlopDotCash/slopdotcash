// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

interface Local {
  readonly name?: string;
  readonly method?: number;
  readonly flags?: number;
  readonly compressed?: number;
  readonly size?: number;
}

function zip(local: Local = {}): Uint8Array {
  const content = new TextEncoder().encode('{"ok":true}');
  const localName = new TextEncoder().encode(local.name ?? "receipt.json");
  const centralName = new TextEncoder().encode("receipt.json");
  const head = new Uint8Array(30 + localName.length + content.length);
  const headView = new DataView(head.buffer);
  headView.setUint32(0, 0x04034b50, true);
  headView.setUint16(6, local.flags ?? 0, true);
  headView.setUint16(8, local.method ?? 0, true);
  headView.setUint32(18, local.compressed ?? content.length, true);
  headView.setUint32(22, local.size ?? content.length, true);
  headView.setUint16(26, localName.length, true);
  head.set(localName, 30);
  head.set(content, 30 + localName.length);
  const directory = new Uint8Array(46 + centralName.length);
  const directoryView = new DataView(directory.buffer);
  directoryView.setUint32(0, 0x02014b50, true);
  directoryView.setUint16(10, 0, true);
  directoryView.setUint32(20, content.length, true);
  directoryView.setUint32(24, content.length, true);
  directoryView.setUint16(28, centralName.length, true);
  directoryView.setUint32(38, (0o100644 << 16) >>> 0, true);
  directoryView.setUint32(42, 0, true);
  directory.set(centralName, 46);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, 1, true);
  endView.setUint16(10, 1, true);
  endView.setUint32(12, directory.length, true);
  endView.setUint32(16, head.length, true);
  const archive = new Uint8Array(head.length + directory.length + end.length);
  archive.set(head, 0);
  archive.set(directory, head.length);
  archive.set(end, head.length + directory.length);
  return archive;
}

describe("onlyZipEntry local header binding", () => {
  it("returns the entry only when the local header names the same entry as the central record", () => {
    expect(new TextDecoder().decode(onlyZipEntry(zip(), "receipt.json", 1000) ?? new Uint8Array())).toBe('{"ok":true}');
    expect(onlyZipEntry(zip({ name: "other.txt" }), "receipt.json", 1000)).toBeNull();
    expect(onlyZipEntry(zip({ method: 8 }), "receipt.json", 1000)).toBeNull();
    expect(onlyZipEntry(zip({ size: 999 }), "receipt.json", 1000)).toBeNull();
    expect(onlyZipEntry(zip({ compressed: 999 }), "receipt.json", 1000)).toBeNull();
    // A data-descriptor entry legitimately carries zero local sizes.
    expect(onlyZipEntry(zip({ flags: 0x08, compressed: 0, size: 0 }), "receipt.json", 1000)).not.toBeNull();
  });
});
