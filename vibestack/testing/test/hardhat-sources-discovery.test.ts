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
  it("reads the top-level paths.sources, not a nested one, and the last duplicate wins", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-depth-"));
    try {
      for (const [dir, count] of [["contracts", 1], ["custom-contracts", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
      }
      const cfg = path.join(root, "hardhat.config.ts");
      fs.writeFileSync(cfg, "export default { nested: { paths: { sources: \"./contracts\" } }, paths: { sources: \"./custom-contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "export default { paths: { nested: { sources: \"./contracts\" }, sources: \"./custom-contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "export default { paths: { sources: \"./contracts\" }, paths: { sources: \"./custom-contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "export default { paths: { sources: \"./custom-contracts\", sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a sources directory that symlinks outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "Token.sol"), "contract Token {}\n");
      fs.symlinkSync(outside, path.join(root, "linked"), "dir");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: \"./linked\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers contracts kept at the repo root when sources is dot", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-root-"));
    try {
      fs.writeFileSync(path.join(root, "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: \".\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: \"./\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads paths.sources written as path.join(__dirname, ...)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-join-"));
    try {
      for (const dir of ["custom", "contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), 'import path from "node:path";\nexport default { paths: { sources: path.join(__dirname, "custom") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), 'export default { paths: { sources: path.resolve(__dirname, "custom") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers root contracts when sources is path.join or path.resolve of __dirname alone", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-root-call-"));
    try {
      fs.writeFileSync(path.join(root, "Token.sol"), "contract Token {}\n");
      for (const method of ["join", "resolve"]) {
        fs.writeFileSync(path.join(root, "hardhat.config.cjs"), `const path = require("node:path");\nmodule.exports = { paths: { sources: path.${method}(__dirname) } };\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a hardhat config symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(outside, "hardhat.config.ts"), 'export default { paths: { sources: "./custom" } };\n');
      fs.symlinkSync(path.join(outside, "hardhat.config.ts"), path.join(root, "hardhat.config.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "hardhat.config.ts"));
      fs.writeFileSync(path.join(root, "hardhat-config.local.ts"), 'export default { paths: { sources: "./custom" } };\n');
      fs.symlinkSync(path.join(root, "hardhat-config.local.ts"), path.join(root, "hardhat.config.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not scan a default contracts directory symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-default-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-default-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "Token.sol"), "contract Token {}\n");
      fs.symlinkSync(outside, path.join(root, "contracts"));
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { solidity: \"0.8.24\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "contracts"));
      fs.mkdirSync(path.join(root, "real-contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "real-contracts", "Token.sol"), "contract Token {}\n");
      fs.symlinkSync(path.join(root, "real-contracts"), path.join(root, "contracts"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("refuses an absolute later segment in a path.resolve sources value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-resolve-abs-"));
    try {
      fs.mkdirSync(path.join(root, "custom", "etc"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "etc", "A.sol"), "contract A {}\n");
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.js"), 'module.exports = { paths: { sources: path.resolve(__dirname, "custom", "/etc") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.js"), 'module.exports = { paths: { sources: path.resolve(__dirname, "custom", "etc") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("recovers after an unterminated string and reads a regex after a closing brace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-unterminated-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "const broken = \"unterminated\nif (ready) { go(); } /a\\/\\/b/.test(name);\nexport default { paths: { sources: \"./custom\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a concatenated paths.sources as its first literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-concat-"));
    try {
      fs.mkdirSync(path.join(root, "contracts", "v2"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "contracts", "v2", "Vault.sol"), "contract Vault {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: './contracts' + '/v2' } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { paths: { sources: './contracts/v2', } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes string escapes in a paths.sources directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-escaped-sources-"));
    try {
      fs.mkdirSync(path.join(root, "src-contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "src-contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), 'export default { paths: { sources: "./src\\u002dcontracts" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), 'export default { paths: { sources: path.join(__dirname, "src\\u002dcontracts") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), 'export default { paths: { sources: "./src\\u00zzcontracts" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a path.join sources value with a trailing comma", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-trailing-comma-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "import path from 'node:path';\nexport default { paths: { sources: path.join(__dirname, \"contracts\",) } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "import path from 'node:path';\nexport default { paths: { sources: path.resolve(__dirname, \"contracts\" , ) } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("hardhat exported identifier scope (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a function-local shadow does not replace the exported top-level config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-shadow-"));
    try {
      for (const [dir, count] of [["evil-contracts", 2], ["real-contracts", 3], ["contracts", 1]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
      }
      const cfg = path.join(root, "hardhat.config.ts");
      fs.writeFileSync(cfg, 'function unused() {\n  const config = { paths: { sources: "evil-contracts" } };\n  return config;\n}\nconst config = { paths: { sources: "real-contracts" } };\nexport default config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "real-contracts" } };\nfunction unused() {\n  const config = { paths: { sources: "evil-contracts" } };\n  return config;\n}\nexport default config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("lets a later duplicate paths key with a non-object value override an earlier paths object", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-dup-paths-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "hardhat.config.ts");
      fs.writeFileSync(cfg, 'export default { paths: { sources: "custom" }, paths: undefined };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, 'export default { paths: { sources: "custom" }, paths: somePaths };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'export default { paths: undefined, paths: { sources: "custom" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines when a spread after paths.sources may override it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-spread-"));
    try {
      for (const dir of ["contracts", "custom-contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'export default { paths: { sources: "./contracts", ...{ sources: "./custom-contracts" } } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'export default { paths: { ...{ sources: "./custom-contracts" }, sources: "./contracts" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("declines when a spread after paths at the config level may override it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-topspread-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "custom", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'export default { paths: { sources: "./custom" }, ...overrides };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'export default { ...overrides, paths: { sources: "./custom" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'export default { paths: { sources: "./custom" }, plugins: [...extra] };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines a join/resolve sources value with a trailing concatenation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-join-concat-"));
    try {
      for (const dir of ["custom", "custom/v2"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "custom", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "custom", "v2", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'const path = require("path");\nmodule.exports = { paths: { sources: path.join(__dirname, "custom") + "/v2" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const path = require("path");\nmodule.exports = { paths: { sources: path.resolve(__dirname, "custom") + "/v2" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const path = require("path");\nmodule.exports = { paths: { sources: path.join(__dirname, "custom") } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores an export assignment inside an uncalled function", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-deadexport-"));
    try {
      for (const dir of ["real", "evil", "contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "real", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'module.exports = { paths: { sources: "./real" } };\nfunction unused() { module.exports = { paths: { sources: "./evil" } }; }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports = { paths: { sources: "./evil" } };\nmodule.exports = { paths: { sources: "./real" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads paths.sources after a regex literal following a spread", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-spread-regex-"));
    try {
      fs.mkdirSync(path.join(root, "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom/Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.js"),
        'const r = [.../a"b/]; export default { paths: { sources: "./custom" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back to contracts when the config exports nothing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-noexport-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "evil", "One.sol"), "contract One {}\n");
      fs.writeFileSync(path.join(root, "evil", "Two.sol"), "contract Two {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.js"),
        'const unrelated = { paths: { sources: "./evil" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines instead of scanning the stale declaration when the exported config is mutated", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-mutated-"));
    try {
      fs.mkdirSync(path.join(root, "old"), { recursive: true });
      fs.writeFileSync(path.join(root, "old", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "old", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\nconfig.paths.sources = \"./contracts\";\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\nconfig.paths = { sources: \"./contracts\" };\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "let config = { paths: { sources: \"./old\" } };\nconfig = { paths: { sources: \"./contracts\" } };\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\nconfig.paths += suffix;\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\nconfig.paths ??= { sources: \"./contracts\" };\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines a shorthand paths.sources instead of scanning the default contracts dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-shorthand-"));
    try {
      fs.mkdirSync(path.join(root, "custom-contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom-contracts", "Token.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Stale.sol"), "contract Stale {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        'const sources = "./custom-contracts";\nexport default { paths: { sources } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        'const sources = "./custom-contracts";\nexport default { paths: { cache: "./cache", sources } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        'export default { paths: { note: sources, sources: "./custom-contracts" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized Hardhat config for paths.sources", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "contracts", "Vault.sol"), "contract Vault {}\n");
      fs.mkdirSync(path.join(root, "old"), { recursive: true });
      fs.writeFileSync(path.join(root, "old", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "//" + "x".repeat(1048576) + "\nexport default { paths: { sources: \"./old\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "export default { paths: { sources: \"./old\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("declines when the exported config is mutated through Object.assign or delete", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-assign-"));
    try {
      fs.mkdirSync(path.join(root, "old"), { recursive: true });
      fs.writeFileSync(path.join(root, "old", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "old", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\nObject.assign(config, { paths: { sources: \"./contracts\" } });\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./old\" } };\ndelete config.paths;\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nconst other = Object.assign({}, config);\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("declines when a called function mutates the exported config before the export", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-fn-mutate-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "evil", "E1.sol"), "contract E1 {}\n");
      fs.writeFileSync(path.join(root, "evil", "E2.sol"), "contract E2 {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nfunction tweak() { config.paths = { sources: \"./evil\" }; }\ntweak();\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nfunction tweak() { Object.assign(config, { paths: { sources: \"./evil\" } }); }\ntweak();\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nfunction tweak() { delete config.paths; }\ntweak();\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const config = { paths: { sources: \"./contracts\" } };\nfunction unused() { const config = { paths: { sources: \"./evil\" } }; return config; }\nexport default config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a ternary paths decoy after the real paths block", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-ternary-paths-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "evil", "E1.sol"), "contract E1 {}\n");
      fs.writeFileSync(path.join(root, "evil", "E2.sol"), "contract E2 {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "const cond = true;\nconst paths = {};\nexport default { paths: { sources: \"./contracts\" }, x: cond ? paths : { sources: \"./evil\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        "export default { \"paths\": { \"sources\": \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers sources through a dollar-bearing exported config name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-dollar-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "old", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        'const $config = { paths: { sources: "./old" } };\nexport default $config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        'const config$ = { paths: { sources: "./old" } };\nconfig$.paths = {};\nexport default config$;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines when an inline export is mutated or deleted afterwards", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-inline-mutate-"));
    try {
      for (const dir of ["contracts", "sub", "other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "sub", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "other", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "other", "C.sol"), "contract C {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, "module.exports = { paths: { sources: \"./sub\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "module.exports = { paths: { sources: \"./sub\" } };\nmodule.exports.paths.sources = \"./other\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, "module.exports = { paths: { sources: \"./sub\" } };\ndelete module.exports.paths;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, "module.exports = { paths: { sources: \"./sub\" } };\nObject.assign(module.exports, { paths: { sources: \"./other\" } });\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("stays correct with dense decoy paths and sources keys before the real config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-dense-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      const decoys = "decoy: { paths: { sources: './old' } },\n".repeat(4000);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"),
        `export default { ${decoys} paths: { sources: "./contracts" } };\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines shorthand or dynamic paths instead of scanning the default contracts dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-paths-dynamic-"));
    try {
      for (const dir of ["contracts", "custom-contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom-contracts", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "hardhat.config.ts");
      fs.writeFileSync(cfg, 'const paths = { sources: "./custom-contracts" };\nexport default { paths };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const externalPaths = { sources: "./custom-contracts" };\nexport default { paths: externalPaths };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'export default { paths: { sources: "./custom-contracts" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'export default { solidity: "0.8.0" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("declines when the exported config is mutated through an alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-alias-"));
    try {
      for (const dir of ["contracts", "custom", "other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nconst p = config.paths;\np.sources = "./other";\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nconst c = config;\nc.paths.sources = "./other";\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines when the exported config is mutated via defineProperty or Reflect.set", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-defineprop-"));
    try {
      for (const dir of ["contracts", "custom", "other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "hardhat.config.js");
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nObject.defineProperty(config, "paths", { value: { sources: "./other" } });\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nReflect.set(config, "paths", { sources: "./other" });\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const config = { paths: { sources: "./custom" } };\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
