import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lintPolyglotOwner } from "../../lint-polyglot.ts";

function ownerWith(source: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-sol-lint-"));
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(path.join(root, "src", "A.sol"), source);
  return root;
}

describe("lintPolyglotOwner solidity comments", () => {
  it("reads a nested block comment as a comment to its outer close", async () => {
    const root = ownerWith("contract A { /* outer /* inner */ tx.origin; */ function f() public {} }\n");
    const result = await lintPolyglotOwner(root, "solidity");
    expect(result.issues).toEqual([]);
  });
  it("still flags tx.origin in code", async () => {
    const root = ownerWith("contract A { function f() public view returns (address) { return tx.origin; } }\n");
    const result = await lintPolyglotOwner(root, "solidity");
    expect(result.issues.map((issue) => issue.rule)).toEqual(["solidity/tx-origin"]);
  });
});
