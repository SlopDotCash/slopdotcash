import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentFiles } from "../agent.ts";

describe("agentFiles", () => {
  it("leaves test files beside the agent out of the agent", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-files-"));
    for (const name of ["box.ts", "bootstrap.sh", "box.test.ts", "wire.spec.js", "types.d.ts", "shim.sh"])
      fs.writeFileSync(path.join(dir, name), "");
    expect(agentFiles(dir).map((file) => path.basename(file))).toEqual(["bootstrap.sh", "box.ts"]);
  });
});
