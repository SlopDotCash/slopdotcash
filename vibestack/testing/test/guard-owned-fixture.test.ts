import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ownedReason } from "../../guard.ts";

describe("ownedReason fixture inputs", () => {
  it("does not own tool-named paths that are fixture input", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-guard-owned-"));
    try {
      fs.mkdirSync(path.join(scratch, ".git"));
      fs.writeFileSync(path.join(scratch, "package.json"), "{}\n");
      expect(ownedReason(path.join(scratch, "fixtures/.studio/state.json"))).toBeUndefined();
      expect(ownedReason(path.join(scratch, "fixtures/spec/lock.json"))).toBeUndefined();
      expect(ownedReason(path.join(scratch, "fixtures/lemmascript.json"))).toBeUndefined();
      expect(ownedReason(path.join(scratch, ".studio/state.json"))).toBeDefined();
      expect(ownedReason(path.join(scratch, "spec/lock.json"))).toBeDefined();
      expect(ownedReason(path.join(scratch, "gen/fixtures/out.ts"))).toBeDefined();
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
