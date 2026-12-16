import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDefaultBranch } from "../cache.ts";

describe("getDefaultBranch", () => {
  it("a packed-refs file with CRLF endings still names the default branch", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));
    fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".git", "HEAD"), "ref: refs/heads/feature/x\n");
    fs.writeFileSync(path.join(dir, ".git", "packed-refs"), "# pack-refs with: peeled fully-peeled sorted \r\n0123456789abcdef0123456789abcdef01234567 refs/heads/develop\r\n");
    expect(getDefaultBranch(dir)).toBe("develop");
  });
});
