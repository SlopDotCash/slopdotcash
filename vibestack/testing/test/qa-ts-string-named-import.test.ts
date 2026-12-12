import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { extractDirectImports } from "../../qa/cache.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-string-import-")));
fs.mkdirSync(path.join(root, "src"), { recursive: true });
fs.writeFileSync(path.join(root, "src/y.ts"), "export const ab = 1;\n");
fs.writeFileSync(path.join(root, "src/main.ts"), "");

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("extractDirectImports string-named imports", () => {
  it("fingerprints the module behind a string-named import", () => {
    const main = path.join(root, "src/main.ts");
    expect(extractDirectImports(root, main, 'import { "a-b" as ab } from "./y.ts";\n').files).toEqual(["src/y.ts"]);
    expect(extractDirectImports(root, main, "import def, { 'a-b' as ab } from \"./y.ts\";\n").files).toEqual(["src/y.ts"]);
    expect(extractDirectImports(root, main, 'export { "a-b" as ab } from "./y.ts";\n').files).toEqual(["src/y.ts"]);
    expect(extractDirectImports(root, main, 'import { ab } from "./y.ts";\n').files).toEqual(["src/y.ts"]);
  });
});
