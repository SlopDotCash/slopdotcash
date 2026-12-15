import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withLockBy } from "../lock.ts";

describe("withLockBy", () => {
  it("a lock directory with no pid file is broken, not waited on forever", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lock-pidless-"));
    try {
      const lock = path.join(root, "thing.lock");
      fs.mkdirSync(lock);
      await expect(withLockBy(lock, Date.now() + 5_000, () => "ran", "missed")).resolves.toBe("ran");
      expect(fs.existsSync(lock)).toBe(false);
      await expect(withLockBy(lock, Date.now() + 5_000, () => "ran again", "missed")).resolves.toBe("ran again");
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
