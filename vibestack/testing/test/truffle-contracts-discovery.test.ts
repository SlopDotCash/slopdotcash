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
});
