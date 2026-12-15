import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appendJsonlRotated } from "../lock.ts";

describe("appendJsonlRotated", () => {
  it("keeps no lines when keepLines is zero", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jsonl-keep-"));
    try {
      const file = path.join(dir, "log.jsonl"), lock = path.join(dir, "log.lock");
      fs.writeFileSync(file, "{\"a\":1}\n{\"b\":2}\n");
      await appendJsonlRotated(file, { c: 3 }, lock, 1, 0);
      expect(fs.readFileSync(file, "utf8")).toBe("");
      fs.writeFileSync(file, "{\"a\":1}\n{\"b\":2}\n");
      await appendJsonlRotated(file, { c: 3 }, lock, 1, 2);
      expect(fs.readFileSync(file, "utf8")).toBe("{\"b\":2}\n{\"c\":3}\n");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
