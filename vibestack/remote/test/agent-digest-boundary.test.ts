import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentDigest } from "../agent.ts";

describe("agentDigest", () => {
  it("a file boundary inside the content does not forge another file set", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-agent-"));
    try {
      const one = path.join(root, "one", "a.ts");
      const twoA = path.join(root, "two", "a.ts");
      const twoB = path.join(root, "two", "b.ts");
      fs.mkdirSync(path.dirname(one), { recursive: true });
      fs.mkdirSync(path.dirname(twoA), { recursive: true });
      fs.writeFileSync(one, "x\0b.ts\0y");
      fs.writeFileSync(twoA, "x");
      fs.writeFileSync(twoB, "y");
      expect(agentDigest([one])).not.toBe(agentDigest([twoA, twoB]));
      expect(agentDigest([twoA, twoB])).toBe(agentDigest([twoA, twoB]));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
