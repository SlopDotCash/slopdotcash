import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { mutateProtoNotes } from "../src/prototypes.ts";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("prototype note ids", () => {
  it("a stored note id with hundreds of digits does not mint nInfinity or hang the next adds", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-proto-note-id-"));
    tmpDirs.push(root);
    const protoDir = path.join(root, "prototype");
    fs.mkdirSync(protoDir, { recursive: true });
    fs.writeFileSync(path.join(protoDir, "index.html"), "<html></html>\n");
    const hugeId = `n${"9".repeat(400)}`;
    fs.writeFileSync(
      path.join(protoDir, ".notes.json"),
      JSON.stringify({ v: 1, notes: [{ id: hugeId, file: "index.html", xy: [5, 5], note: "crafted" }] }),
    );
    const first = mutateProtoNotes(root, { op: "add", file: "index.html", xy: [10, 10], note: "first" }, 0);
    const second = mutateProtoNotes(root, { op: "add", file: "index.html", xy: [20, 20], note: "second" }, 0);
    expect(first.id).toBe("n1");
    expect(second.id).toBe("n2");
  });
});
