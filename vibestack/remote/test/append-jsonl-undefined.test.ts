import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appendJsonlRotated } from "../lock.ts";

describe("appendJsonlRotated", () => {
  it("writes null, not the literal undefined, for an undefined entry", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jsonl-"));
    const file = join(dir, "log.jsonl");
    await appendJsonlRotated(file, undefined, join(dir, "lock"));
    await appendJsonlRotated(file, { ok: true }, join(dir, "lock"));
    const lines = readFileSync(file, "utf8").trimEnd().split("\n");
    expect(JSON.parse(lines[0]!)).toBeNull();
    expect(JSON.parse(lines[1]!)).toEqual({ ok: true });
  });
});
