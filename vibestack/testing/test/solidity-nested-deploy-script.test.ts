import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findSolidityDeployScripts } from "../../package.ts";

describe("findSolidityDeployScripts", () => {
  it("finds deploy scripts nested under script/", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-deploy-"));
    try {
      fs.mkdirSync(path.join(root, "script/nested"), { recursive: true });
      fs.writeFileSync(path.join(root, "script/Top.s.sol"), "");
      fs.writeFileSync(path.join(root, "script/nested/Deploy.s.sol"), "");
      fs.writeFileSync(path.join(root, "script/nested/Helper.sol"), "");
      expect(findSolidityDeployScripts(root)).toEqual([
        "script/Top.s.sol",
        "script/nested/Deploy.s.sol",
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
