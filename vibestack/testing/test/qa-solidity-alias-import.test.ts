import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { extractDirectImports } from "../../qa/cache.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-sol-alias-")));
fs.mkdirSync(path.join(root, "src"), { recursive: true });
fs.writeFileSync(path.join(root, "src/a.sol"), "contract A {}\n");
fs.writeFileSync(path.join(root, "src/main.sol"), "");

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("extractDirectImports Solidity alias imports", () => {
  it("fingerprints the file behind a global alias import", () => {
    const main = path.join(root, "src/main.sol");
    expect(extractDirectImports(root, main, 'import "./a.sol" as A;\n').files).toEqual(["src/a.sol"]);
    expect(extractDirectImports(root, main, 'import "./a.sol";\n').files).toEqual(["src/a.sol"]);
    expect(extractDirectImports(root, main, 'import * as A from "./a.sol";\n').files).toEqual(["src/a.sol"]);
    expect(extractDirectImports(root, main, 'import {A as B} from "./a.sol";\n').files).toEqual(["src/a.sol"]);
  });
});
