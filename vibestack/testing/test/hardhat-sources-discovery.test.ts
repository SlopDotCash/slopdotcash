import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("hardhat sources discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers the Hardhat sources directory from paths.sources and defaults to contracts", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "// paths: { sources: \"./old\" }\nexport default { paths: { sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { solidity: \"0.8.24\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "hardhat.config.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a paths block mentioned inside a string or template literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-ghost-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "contracts", "Vault.sol"), "contract Vault {}\n");
      fs.mkdirSync(path.join(root, "old"), { recursive: true });
      fs.writeFileSync(path.join(root, "old", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "const note = \"paths: { sources: './old' }\";\nexport default { paths: { sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "const note = \"paths: { sources: './old' }\";\nexport default { solidity: \"0.8.24\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "const note = `paths: { sources: './old' }`;\nexport default { paths: { note: \"sources: './old'\", sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a custom non-default sources directory and rejects absolute, traversal, and template values", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-custom-"));
    try {
      for (const dir of ["contracts", "custom-contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom-contracts", "Vault.sol"), "contract Vault {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: \"./custom-contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      for (const bad of ["\"/etc/contracts\"", "\"../outside\"", "`./custom-contracts/${name}`"]) {
        fs.writeFileSync(path.join(root, "hardhat.config.ts"), `export default { paths: { sources: ${bad} } };\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(0);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("is not desynced by a regex literal containing quotes, reads quoted keys, and anchors to the exported config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-regex-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "custom-contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom-contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "custom-contracts", "Vault.sol"), "contract Vault {}\n");
      fs.writeFileSync(
        path.join(root, "hardhat.config.ts"),
        "const quoteRe = /[\"']/;\nconst slashRe = /https?:\\/\\//;\nexport default { paths: { sources: \"./custom-contracts\" } };\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(
        path.join(root, "hardhat.config.ts"),
        "export default { \"paths\": { \"sources\": \"./custom-contracts\" } };\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(
        path.join(root, "hardhat.config.ts"),
        "const ghost = /paths: { sources: '.\\/custom-contracts' }/;\nexport default { solidity: \"0.8.24\" };\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(
        path.join(root, "hardhat.config.ts"),
        "const other = { paths: { sources: \"./contracts\" } };\nexport default { paths: { sources: \"./custom-contracts\" } };\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(
        path.join(root, "hardhat.config.js"),
        "const other = { paths: { sources: \"./contracts\" } };\nmodule.exports = { paths: { sources: \"./custom-contracts\" } };\n",
      );
      fs.rmSync(path.join(root, "hardhat.config.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(
        path.join(root, "hardhat.config.js"),
        "const other = { paths: { sources: \"./custom-contracts\" } };\nmodule.exports = { solidity: \"0.8.24\" };\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(
        path.join(root, "hardhat.config.js"),
        "const other = { paths: { sources: \"./contracts\" } };\nconst config = { paths: { sources: \"./custom-contracts\" } };\nmodule.exports = config;\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads only the top-level paths/sources keys, with duplicate keys resolving last-wins", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-depth-"));
    try {
      const counts: Record<string, number> = { contracts: 1, custom: 2, old: 3 };
      for (const [dir, count] of Object.entries(counts)) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) {
          fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
        }
      }
      const scanned = (config: string): number => {
        fs.writeFileSync(path.join(root, "hardhat.config.ts"), config);
        return auditExternalServices(root).scannedFiles;
      };
      // A nested paths block before the real top-level one is not the config's.
      expect(scanned("export default { nested: { paths: { sources: \"./old\" } }, paths: { sources: \"./custom\" } };\n")).toBe(2);
      // Likewise a nested sources inside paths does not shadow the real key.
      expect(scanned("export default { paths: { nested: { sources: \"./old\" }, sources: \"./custom\" } };\n")).toBe(2);
      // Duplicate keys resolve last-wins, as in JS.
      expect(scanned("export default { paths: { sources: \"./old\" }, paths: { sources: \"./custom\" } };\n")).toBe(2);
      expect(scanned("export default { paths: { sources: \"./custom\" }, paths: { sources: \"./old\" } };\n")).toBe(3);
      expect(scanned("export default { paths: { sources: \"./old\", sources: \"./custom\" } };\n")).toBe(2);
      expect(scanned("export default { paths: { sources: \"./custom\", sources: \"./old\" } };\n")).toBe(3);
      // Nested-only paths/sources fall back to the contracts default.
      expect(scanned("export default { nested: { paths: { sources: \"./old\" } } };\n")).toBe(1);
      expect(scanned("export default { paths: { nested: { sources: \"./old\" } } };\n")).toBe(1);
      // A later duplicate paths without sources replaces the earlier one.
      expect(scanned("export default { paths: { sources: \"./custom\" }, paths: { tests: \"./old\" } };\n")).toBe(1);
      // A later duplicate sources with a non-string value is rejected, not
      // silently replaced by the earlier string.
      expect(scanned("export default { paths: { sources: \"./custom\", sources: someDir } };\n")).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
