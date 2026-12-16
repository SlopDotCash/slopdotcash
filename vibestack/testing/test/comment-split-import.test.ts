import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { copyLocalImports } from "../../compare.ts";

describe("copyLocalImports", () => {
  it("copies imports split by comments", () => {
    const src = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-import-src-"));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-import-dest-"));
    fs.writeFileSync(path.join(src, "helper.md"), "helper\n");
    fs.writeFileSync(path.join(src, "other.md"), "other\n");
    fs.writeFileSync(path.join(src, "plain.md"), "plain\n");
    copyLocalImports(
      'import helper /* shared */ from "./helper"\nimport other // shared\nfrom "./other"\nimport plain from "./plain"\n',
      src,
      dest,
    );
    expect(fs.readFileSync(path.join(dest, "helper.md"), "utf8")).toBe("helper\n");
    expect(fs.readFileSync(path.join(dest, "other.md"), "utf8")).toBe("other\n");
    expect(fs.readFileSync(path.join(dest, "plain.md"), "utf8")).toBe("plain\n");
  });
});
