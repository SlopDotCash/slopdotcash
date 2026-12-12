import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appendJsonlRotated, withLock } from "../lock.ts";

describe("appendJsonlRotated", () => {
  it("appends under the rotation lock, so a record cannot land between a rotation's read and write-back", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-jsonl-"));
    try {
      const file = path.join(dir, "runs.jsonl");
      const lock = path.join(dir, "runs.lock");
      const seed = [1, 2, 3, 4, 5].map((n) => JSON.stringify({ n })).join("\n") + "\n";
      fs.writeFileSync(file, seed);
      let release!: () => void;
      let acquired!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const got = new Promise<void>((resolve) => { acquired = resolve; });
      const held = withLock(lock, async () => { acquired(); await gate; });
      await got;
      const appending = appendJsonlRotated(file, { n: 6 }, lock, 10, 2);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(fs.readFileSync(file, "utf8")).toBe(seed);
      release();
      await held;
      await appending;
      expect(fs.readFileSync(file, "utf8")).toBe('{"n":5}\n{"n":6}\n');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps no lines when keepLines is zero", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-jsonl-"));
    try {
      const file = path.join(dir, "runs.jsonl");
      fs.writeFileSync(file, '{"n":1}\n{"n":2}\n');
      await appendJsonlRotated(file, { n: 3 }, path.join(dir, "runs.lock"), 1, 0);
      expect(fs.readFileSync(file, "utf8")).toBe("");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
