import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { readRecordedSdkHash } from "../solana-idl.ts";

it("reads a recorded SDK hash case-insensitively", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solana-sdk-hash-"));
  const hash = "ABCDEF".repeat(10) + "ABCD";
  fs.writeFileSync(path.join(dir, "index.ts"), `// vibestack-idl-hash: ${hash}\n`);
  expect(readRecordedSdkHash(dir)).toBe(hash.toLowerCase());
  fs.writeFileSync(path.join(dir, ".vibestack-idl-hash"), `${hash}\n`);
  expect(readRecordedSdkHash(dir)).toBe(hash.toLowerCase());
});
