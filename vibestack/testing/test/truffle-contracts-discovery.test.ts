import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("truffle contracts discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers the Truffle contracts_directory and defaults to contracts", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-"));
    try {

      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = {\n  // contracts_directory: \"./old\",\n  contracts_directory: path.join(__dirname, \"contracts\"),\n};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = {};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "contracts", "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "sub", "Sub.sol"), "contract Sub {}\n");
      fs.writeFileSync(path.join(root, "contracts", "sub", "Sub2.sol"), "contract Sub2 {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = { contracts_directory: path.join(__dirname, \"contracts\", \"sub\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = { contracts_directory: path.join(__dirname, \"contracts\", \"..\", \"old\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.mkdirSync(path.join(root, "custom", "etc"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "etc", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = { contracts_directory: path.resolve(__dirname, \"custom\", \"/etc\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nconst contracts_directory = path.resolve(__dirname, \"custom\", \"/etc\");\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = { contracts_directory: path.resolve(__dirname, \"custom\", \"etc\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { note: \"contracts_directory: './old'\", contracts_directory: \"./contracts\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nmodule.exports = { note: \"contracts_directory: path.join(__dirname, 'old')\", contracts_directory: path.join(__dirname, \"contracts\", \"sub\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { note: \"contracts_directory: './old'\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { \"contracts_directory\": \"./old\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "truffle-config.js"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("survives regex and template decoys, takes the last key, defaults on an unparseable value, and reads .ts and root configs", () => {
    const make = (files: Record<string, string>): string => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-recover-"));
      for (const [rel, body] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), body);
      }
      return root;
    };
    const sol = "contract Token {}\n";
    const roots: string[] = [];
    try {
      roots.push(make({
        "contracts/Token.sol": sol, "old/Token.sol": sol, "old/Other.sol": sol,
        "truffle-config.js": "const re = /\"/; const note = `x ${\"contracts_directory: './old'\"} y`;\nmodule.exports = { contracts_directory: \"./contracts\" };\n",
      }));
      expect(auditExternalServices(roots[0]!).scannedFiles).toBe(1);
      roots.push(make({
        "contracts/Token.sol": sol, "old/Token.sol": sol, "old/Other.sol": sol,
        "truffle-config.js": "module.exports = { contracts_directory: \"./old\", contracts_directory: \"./contracts\" };\n",
      }));
      expect(auditExternalServices(roots[1]!).scannedFiles).toBe(1);
      roots.push(make({
        "contracts/Token.sol": sol, "old/Token.sol": sol,
        "truffle-config.js": "const dir = \"old\"; module.exports = { contracts_directory: \"./\" + dir };\n",
      }));
      expect(auditExternalServices(roots[2]!).scannedFiles).toBe(1);
      roots.push(make({
        "contracts/Token.sol": sol, "sub/Token.sol": sol, "sub/Other.sol": sol,
        "truffle-config.ts": "export default { contracts_directory: \"./sub\" };\n",
      }));
      expect(auditExternalServices(roots[3]!).scannedFiles).toBe(2);
      roots.push(make({
        "Token.sol": sol, "contracts/Token.sol": sol,
        "truffle-config.js": "module.exports = { contracts_directory: \".\" };\n",
      }));
      expect(auditExternalServices(roots[4]!).scannedFiles).toBe(3);
      roots.push(make({
        "contracts/Token.sol": sol, "old/Token.sol": sol, "old/Other.sol": sol,
        "truffle-config.js": "const dir = \"old\"; module.exports = { contracts_directory: `./${dir}` };\n",
      }));
      expect(auditExternalServices(roots[5]!).scannedFiles).toBe(1);
    } finally {
      for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a division after ++ or a keyword-named property as a regex, and survives nested templates", () => {
    const make = (config: string): string => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-div-"));
      for (const rel of ["contracts/Token.sol", "sub/Token.sol", "sub/Other.sol", "old/Token.sol"]) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), config);
      return root;
    };
    const roots: string[] = [];
    try {
      roots.push(make("let n = 1; const half = n++ / 2;\nmodule.exports = { contracts_directory: \"./sub\" };\n"));
      expect(auditExternalServices(roots[0]!).scannedFiles).toBe(2);
      roots.push(make("const helpers = { return: 4 }; const half = helpers.return / 2;\nmodule.exports = { contracts_directory: \"./sub\" };\n"));
      expect(auditExternalServices(roots[1]!).scannedFiles).toBe(2);
      roots.push(make("const note = `outer ${`inner ${\"contracts_directory: './old'\"} done`} end`;\nmodule.exports = { contracts_directory: \"./sub\" };\n"));
      expect(auditExternalServices(roots[2]!).scannedFiles).toBe(2);
      roots.push(make("const re = /a\\/\\//; if (/b/.test(\"b\")) {}\nmodule.exports = { contracts_directory: \"./sub\" };\n"));
      expect(auditExternalServices(roots[3]!).scannedFiles).toBe(2);
    } finally {
      for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a nested contracts_directory decoy does not override the top-level key, and the assignment form is read", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-nested-"));
    try {
      for (const dir of ["contracts", "sub", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "sub", "Other.sol"), "contract Other {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { contracts_directory: \"./sub\", networks: { helper: { contracts_directory: \"./old\" } } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = {};\nmodule.exports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "exports.contracts_directory = \"./old\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a stale exports alias and a bare exports rebind, as Node does", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-stale-"));
    try {
      for (const [dir, count] of [["contracts", 1], ["sub", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) {
          fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
        }
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = {};\nexports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "exports = { contracts_directory: \"./sub\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "exports = {};\nexports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = {};\nmodule.exports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "exports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("anchors the key to the exported object, keeps the string mask aligned after astral characters, and reads a regex after throw/do", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-anchor-"));
    try {
      for (const [dir, count] of [["contracts", 1], ["sub", 2], ["old", 3]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) {
          fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
        }
      }
      const astral = String.fromCodePoint(0x1f600, 0x1f600);
      const cases: Array<[string, number]> = [
        ["const d = { contracts_directory: './old' };\nmodule.exports = {};\n", 1],
        ["const d = { contracts_directory: './old' };\nmodule.exports = { contracts_directory: './sub' };\n", 2],
        ["module.exports = { contracts_directory: './old' };\nmodule.exports = {};\n", 1],
        ["const config = { contracts_directory: './sub' };\nmodule.exports = config;\n", 2],
        [`const s = '${astral}'; const note = "contracts_directory: './old'"; module.exports = { contracts_directory: './sub' };\n`, 2],
        ["function f() { throw /\"/; } module.exports = { contracts_directory: './sub' };\n", 2],
        ["do /\"/.test('x'); while (false); module.exports = { contracts_directory: './sub' };\n", 2],
      ];
      for (const [config, expected] of cases) {
        fs.writeFileSync(path.join(root, "truffle-config.js"), config);
        expect(auditExternalServices(root).scannedFiles).toBe(expected);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads path.resolve, shorthand, and spread contracts_directory spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-spellings-"));
    try {
      for (const [dir, count] of [["contracts", 1], ["sub", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) {
          fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
        }
      }
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "const path = require(\"path\");\nmodule.exports = { contracts_directory: path.resolve(__dirname, \"sub\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "const contracts_directory = \"./sub\";\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "const base = { contracts_directory: \"./sub\" };\nmodule.exports = { ...base };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "const base = { contracts_directory: \"./sub\" };\nmodule.exports = { ...base, contracts_directory: \"./contracts\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not take a shorthand declaration decoy inside a string, nor a concatenated shorthand", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-shorthand-decoy-"));
    try {
      for (const [dir, count] of [["contracts", 1], ["sub", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
      }
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "const contracts_directory = \"./sub\";\nconst note = \"const contracts_directory = './contracts'\";\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "const suffix = \"x\";\nconst contracts_directory = \"./sub\" + suffix;\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not follow a contracts_directory symlink out of the root, but keeps an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(outside, "Token2.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, "sub", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "sub", "Token2.sol"), "contract Token {}\n");
      fs.symlinkSync(outside, path.join(root, "linked"), "dir");
      fs.symlinkSync(path.join(root, "sub"), path.join(root, "linked-in"), "dir");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./linked\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./linked-in\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads a path.join shorthand declaration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-join-shorthand-"));
    try {
      fs.mkdirSync(path.join(root, "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, "sub", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "sub", "Token2.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"path\");\nconst contracts_directory = path.join(__dirname, \"sub\");\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not take a ternary string value naming the key as the key itself", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-ternary-decoy-"));
    try {
      for (const dir of ["contracts", "sub", "real"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "real", "Token2.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "sub", "Token2.sol"), "contract Token {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "module.exports = { note: cond ? \"contracts_directory\" : \"./sub\", contracts_directory: \"./real\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "module.exports = { note: cond ? \"contracts_directory\" : \"./sub\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a truffle-config.js symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const manifest = 'module.exports = { contracts_directory: "./contracts" };\n';
      fs.writeFileSync(path.join(outside, "truffle-config.js"), manifest);
      fs.mkdirSync(path.dirname(path.join(root, "truffle-config.js")), { recursive: true });
      fs.symlinkSync(path.join(outside, "truffle-config.js"), path.join(root, "truffle-config.js"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "truffle-config.js"));
      fs.writeFileSync(path.join(root, "truffle-manifest.js"), manifest);
      fs.symlinkSync(path.join(root, "truffle-manifest.js"), path.join(root, "truffle-config.js"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("does not scan a default contracts directory symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-default-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "Token.sol"), "contract Token {}\n");
      fs.symlinkSync(outside, path.join(root, "contracts"), "dir");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = {};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not discover a stale shorthand directory reassigned before export", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-reassigned-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), "let contracts_directory = \"./old\";\ncontracts_directory = \"./contracts\";\nmodule.exports = { contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "let config = { contracts_directory: \"./old\" };\nconfig = {};\nmodule.exports = config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps the declared contracts directory when a migration path uses a similarly named variable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-properties-"));
    try {
      for (const [dir, files] of [["legacy-contracts", ["A.sol"]], ["Current Contracts", ["B.sol", "C.sol"]]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (const file of files) fs.writeFileSync(path.join(root, dir, file), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const path = require(\"node:path\");\nconst contracts_directory = \"./legacy-contracts\";\nmodule.exports = {\n  contracts_directory: \"./Current Contracts\",\n  migrations_directory: path.join(contracts_directory, \"migrations\"),\n  extras: [contracts_directory],\n};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps the explicit contracts directory when a migration path uses the same variable name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-property-value-"));
    try {
      for (const [dir, count] of [["shared", 3], ["contracts", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let index = 0; index < count; index++) {
          fs.writeFileSync(path.join(root, dir, `Token${index}.sol`), "contract Token {}\n");
        }
      }
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const contracts_directory = \"./shared\";\nmodule.exports = {\n  contracts_directory: \"./contracts\",\n  migrations_directory: contracts_directory,\n};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const contracts_directory = \"./shared\";\nmodule.exports = { migrations_directory: \"./migrations\", contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("truffle escaped contracts_directory (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("decodes JS string escapes in contracts_directory before resolving it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-escape-"));
    try {
      fs.mkdirSync(path.join(root, "chain", "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "chain", "contracts", "Token.sol"), "contract Token {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "chain\\u002fcontracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: 'chain\\x2fcontracts' };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "..\\u002fchain/contracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("truffle exported identifier scope (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a function-local shadow does not replace the exported top-level config or spread base", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-shadow-"));
    try {
      for (const [dir, count] of [["evil-contracts", 2], ["real-contracts", 3], ["contracts", 1]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
      }
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'const config = { contracts_directory: "real-contracts" };\nfunction unused() {\n  const config = { contracts_directory: "evil-contracts" };\n  return config;\n}\nmodule.exports = config;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(cfg, 'const base = { contracts_directory: "real-contracts" };\nfunction unused() {\n  const base = { contracts_directory: "evil-contracts" };\n  return base;\n}\nmodule.exports = { ...base };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a trailing comma in a multiline path.join contracts_directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-trailing-comma-"));
    try {
      fs.mkdirSync(path.join(root, "sub"), { recursive: true });
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "sub", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "sub", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'module.exports = {\n  contracts_directory: path.join(\n    __dirname,\n    "sub",\n  ),\n};\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'const contracts_directory = path.resolve(\n  __dirname,\n  "sub",\n);\nmodule.exports = { contracts_directory };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports.contracts_directory = path.join(__dirname, "sub",);\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an apostrophe inside a double-quoted contracts_directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-apostrophe-"));
    try {
      for (const dir of ["contracts", "it's-contracts", 'say"hi']) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "Other.sol"), "contract Other {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./it's-contracts\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: path.join(__dirname, \"it's-contracts\") };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: './say\"hi' };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a computed contracts_directory key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-computed-"));
    try {
      for (const dir of ["sub", "contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "sub", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "sub", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "contracts", "C.sol"), "contract C {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'module.exports = { ["contracts_directory"]: "./sub" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "module.exports = { ['contracts_directory']: path.join(__dirname, 'sub') };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports = { ["contracts_directory"]: "./sub", contracts_directory: "./contracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "./contracts", ["contracts_directory"]: "./sub" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports = { nested: { ["contracts_directory"]: "./sub" } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("applies a contracts_directory mutation through the exported identifier", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-mutate-"));
    try {
      for (const dir of ["contracts", "sub"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "sub", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const config = { contracts_directory: \"./contracts\" };\nconfig.contracts_directory = \"./sub\";\nmodule.exports = config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const config = { contracts_directory: \"./contracts\" };\nmodule.exports = config;\nconfig.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "const config = { contracts_directory: \"./sub\" };\nconst other = {};\nother.contracts_directory = \"./contracts\";\nmodule.exports = config;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("declines discovery when a trailing spread cannot be resolved locally", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-spread-"));
    try {
      for (const dir of ["contracts", "old", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'const base = require("./base");\nmodule.exports = { contracts_directory: "./old", ...base };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "./old", ...require("./base") };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(cfg, 'const base = { contracts_directory: "./custom" };\nmodule.exports = { contracts_directory: "./old", ...base };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'const base = require("./base");\nmodule.exports = { ...base, contracts_directory: "./old" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores export and assignment matches inside an uncalled function", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-deadexport-"));
    try {
      for (const dir of ["real", "evil", "contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "real", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "./real" };\nfunction unused() { module.exports.contracts_directory = "./evil"; }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "./real" };\nfunction unused() { module.exports = { contracts_directory: "./evil" }; }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, 'module.exports = { contracts_directory: "./real" };\nmodule.exports.contracts_directory = "./evil";\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a contractsDir variable and a destructured join", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-var-"));
    try {
      for (const dir of ["contracts", "sub"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "sub", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), 'const contractsDir = "./sub";\nmodule.exports = { contracts_directory: contractsDir };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), 'const { join } = require("path");\nmodule.exports = { contracts_directory: join(__dirname, "sub") };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), 'module.exports = { contracts_directory: require("node:path").join(__dirname, "sub") };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), 'const { join } = require("path");\njoin = () => "contracts";\nmodule.exports = { contracts_directory: join(__dirname, "sub") };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a getter contracts_directory and ignores a ternary key decoy", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-1834-"));
    try {
      for (const dir of ["contracts", "custom/contracts", "real", "ghost"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom/contracts/Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "real/Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), 'module.exports = { get contracts_directory() { return "custom/contracts"; } };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { contracts_directory: 'real', other: flag ? contracts_directory : 'ghost' };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines a getter contracts_directory built by concatenation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-getter-concat-"));
    try {
      for (const dir of ["contracts", "a", "ab"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "a", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { get contracts_directory() { return './a' + 'b'; } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "module.exports = { get contracts_directory() { return 'ab'; } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back to the default when a later shorthand or getter contracts_directory cannot be resolved", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-late-unresolvable-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "old", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "const contracts_directory = process.env.CONTRACTS_DIR;\nmodule.exports = { contracts_directory: './old', contracts_directory };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "module.exports = { contracts_directory: './old', get contracts_directory() { return process.env.CONTRACTS_DIR; } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "module.exports = { contracts_directory: './old' };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a statement regex after an if or while condition as a regex", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-stmt-regex-"));
    try {
      for (const dir of ["contracts", "src/contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "src/contracts", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        'if (x) /"/.test(y); module.exports = { contracts_directory: "src/contracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "while (x) /'/.test(y); module.exports = { contracts_directory: \"src/contracts\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        'const ratio = (a + b) / c;\nmodule.exports = { contracts_directory: "src/contracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves shorthand and getter contracts_directory inside a spread base", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-spread-shorthand-"));
    try {
      for (const dir of ["contracts", "src/contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "src/contracts", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "const contracts_directory = 'src/contracts';\nconst base = { contracts_directory };\nmodule.exports = { ...base };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "const base = { get contracts_directory() { return 'src/contracts'; } };\nmodule.exports = { ...base };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized truffle config, falling back to the default contracts dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-oversized-"));
    try {
      for (const dir of ["contracts", "custom/contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom/contracts", "Extra.sol"), "contract Extra {}\n");
      const pad = `//${"x".repeat(1048576)}\n`;
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        `${pad}module.exports = { contracts_directory: "custom/contracts" };\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        'module.exports = { contracts_directory: "custom/contracts" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("lets an explicit alias assignment after the export override an unknown spread", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-spread-override-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "Extra.sol"), "contract Extra {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "const cfg = { ...require('./base') };\nmodule.exports = cfg;\ncfg.contracts_directory = 'custom';\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "const cfg = { contracts_directory: './old', ...require('./base') };\nmodule.exports = cfg;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ignores an alias mutation after the alias is rebound past the export", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-rebound-"));
    try {
      fs.mkdirSync(path.join(root, "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "real", "Token.sol"), "contract Token {}\n");
      fs.mkdirSync(path.join(root, "decoy"), { recursive: true });
      fs.writeFileSync(path.join(root, "decoy", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "decoy", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"), "let cfg = { contracts_directory: \"real\" };\nmodule.exports = cfg;\ncfg = {};\ncfg.contracts_directory = \"decoy\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "truffle-config.js"), "let cfg = { contracts_directory: \"real\" };\nmodule.exports = cfg;\ncfg.contracts_directory = \"decoy\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a contracts_directory identifier containing a dollar sign", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-dollar-ident-"));
    try {
      fs.mkdirSync(path.join(root, "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "Token.sol"), "contract Token {}\n");
      fs.writeFileSync(path.join(root, "custom", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "const dir$ = 'custom';\nmodule.exports = { contracts_directory: dir$ };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps contracts_directory after spaced member access division", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-spaced-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        "const helpers = { return: 4 };\nconst half = helpers . return / 2;\nmodule.exports = { contracts_directory: \"./custom\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back to contracts when contracts_directory is deleted after the export", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-delete-"));
    try {
      for (const dir of ["contracts", "sub"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "sub", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./sub\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./sub\" };\ndelete module.exports.contracts_directory;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "const cfg = { contracts_directory: \"./sub\" };\nmodule.exports = cfg;\ndelete cfg.contracts_directory;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports.contracts_directory = \"./sub\";\ndelete module.exports.contracts_directory;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "delete module.exports.contracts_directory;\nmodule.exports = { contracts_directory: \"./sub\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"./sub\" };\ndelete module.exports.contracts_directory;\nmodule.exports.contracts_directory = \"./sub\";\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("parses a near-megabyte config full of regex and division fragments in near-linear time", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-quadratic-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      let body = "";
      for (let i = 0; body.length < 900000; i++) {
        body += `const a${i} = x / 2; const r${i} = /ab/; module.exports = { v: ${i} };\n`;
      }
      body += "module.exports = { contracts_directory: \"./custom\" };\n";
      fs.writeFileSync(path.join(root, "truffle-config.js"), body);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a backslash-absolute contracts_directory and function-local shadows", () => {
    if (os.tmpdir() !== "/tmp") return;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-backslash-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-outside-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "Real.sol"), "contract Real {}\n");
      fs.writeFileSync(path.join(outside, "Evil.sol"), "contract Evil {}\n");
      fs.mkdirSync(path.join(root, "tmp", path.basename(outside)), { recursive: true });
      fs.writeFileSync(path.join(root, "tmp", path.basename(outside), "Decoy.sol"), "contract Decoy {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        `module.exports = { contracts_directory: "\\\\tmp\\\\${path.basename(outside)}" };\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.mkdirSync(path.join(root, "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "custom", "Custom.sol"), "contract Custom {}\n");
      fs.writeFileSync(path.join(root, "custom", "Custom2.sol"), "contract Custom2 {}\n");
      fs.writeFileSync(path.join(root, "truffle-config.js"),
        'const contracts_directory = "custom";\nfunction shadow() { const contracts_directory = "contracts"; return contracts_directory; }\nmodule.exports = { contracts_directory };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("declines a contracts_directory built with a logical or ternary operator", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-operator-"));
    try {
      for (const dir of ["contracts", "custom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "custom", "B.sol"), "contract B {}\n");
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"custom\" && \"contracts\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"custom\" ? \"contracts\" : \"other\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { get contracts_directory() { return \"custom\" && \"contracts\"; } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(cfg, "module.exports = { contracts_directory: \"custom\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back when an inline require path call is continued by an operator", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-inline-continued-"));
    try {
      for (const file of ["contracts/A.sol", "custom/B.sol", "custom/C.sol"]) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), "contract Token {}\n");
      }
      const cfg = path.join(root, "truffle-config.js");
      const head = "const path = require(\"node:path\");\nconst { join } = require(\"node:path\");\n";
      for (const [value, expected] of [
        ["require(\"node:path\").join(__dirname, \"custom\")", 2],
        ["path.join(__dirname, \"custom\") + \"-generated\"", 1],
        ["join(__dirname, \"custom\") + \"-generated\"", 1],
        ["require(\"node:path\").join(__dirname, \"custom\") + \"-generated\"", 1],
      ] as const) {
        fs.writeFileSync(cfg, `${head}module.exports = { contracts_directory: ${value} };\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(expected);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads a path.join absolute segment as contained, ignores an uncalled arrow export, and reads a typed config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-join-abs-"));
    try {
      for (const file of ["contracts/A.sol", "sub/B.sol", "sub/C.sol", "custom/D.sol", "custom/E.sol", "custom/F.sol"]) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), "contract Token {}\n");
      }
      const cfg = path.join(root, "truffle-config.js");
      const head = 'const path = require("node:path");\n';
      fs.writeFileSync(cfg, `${head}module.exports = { contracts_directory: path.join(__dirname, "/sub") };\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(cfg, `${head}module.exports = { contracts_directory: "custom" };\nconst later = () => module.exports = { contracts_directory: "sub" };\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(cfg);
      fs.writeFileSync(path.join(root, "truffle-config.ts"),
        'const cfg: any = { contracts_directory: "sub" };\nexport default cfg;\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps the real export past a multiline unused arrow, a typed spread base, and a slash-only join segment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-truffle-review2134-"));
    try {
      for (const file of ["contracts/A.sol", "actual/B.sol", "actual/C.sol", "other/D.sol", "other/E.sol", "other/F.sol"]) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), "contract Token {}\n");
      }
      const cfg = path.join(root, "truffle-config.js");
      fs.writeFileSync(cfg,
        'module.exports = { contracts_directory: "./actual" };\nconst unused = () =>\n  module.exports = { contracts_directory: "./other" };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(cfg);
      fs.writeFileSync(path.join(root, "truffle-config.ts"),
        'const base: { contracts_directory: string } = { contracts_directory: "./actual" };\nexport default { ...base };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "truffle-config.ts"));
      fs.writeFileSync(cfg,
        'const path = require("node:path");\nmodule.exports = { contracts_directory: path.join(__dirname, "/", "actual") };\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
