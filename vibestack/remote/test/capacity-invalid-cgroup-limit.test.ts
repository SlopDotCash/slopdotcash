import { mkdtempSync, writeFileSync } from "node:fs";
import { totalmem, tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { capacity } from "../box.ts";

function limitFile(body: string): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "vibe-cap-")), "memory.max");
  writeFileSync(file, body);
  return file;
}

describe("capacity", () => {
  it("ignores an empty or invalid cgroup limit instead of reporting zero or NaN", () => {
    expect(capacity(limitFile(""))).toBe(totalmem());
    expect(capacity(limitFile("garbage\n"))).toBe(totalmem());
    expect(capacity(limitFile("0\n"))).toBe(totalmem());
    expect(capacity(limitFile("max\n"))).toBe(totalmem());
  });
  it("honours a real limit below total memory", () => {
    expect(capacity(limitFile("1048576\n"))).toBe(1048576);
  });
});
