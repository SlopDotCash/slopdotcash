import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { writtenFormat } from "../warm.ts";

describe("writtenFormat", () => {
  it("learns the format past three unreadable newest entries", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-warm-"));
    const names: string[] = [];
    const put = (name: string, bytes: Buffer, at: number) => {
      fs.writeFileSync(path.join(dir, name), bytes);
      fs.utimesSync(path.join(dir, name), at / 1000, at / 1000);
      names.push(name);
    };
    put("spec-aaaaaaaaaaaaaaaaaaaaaaaa.json.gz", gzipSync("{}"), 1_000_000);
    put("spec-bbbbbbbbbbbbbbbbbbbbbbbb.json.gz", Buffer.from("junk"), 2_000_000);
    put("spec-cccccccccccccccccccccccc.json.gz", Buffer.from("junk"), 3_000_000);
    put("spec-dddddddddddddddddddddddd.json.gz", Buffer.from("junk"), 4_000_000);
    expect(writtenFormat(dir, names)).toBe("plain");
  });
});
