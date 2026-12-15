import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractTitle } from "../src/prototypes.ts";

describe("extractTitle", () => {
  it("ignores a title inside a comment or script", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-proto-"));
    const file = path.join(dir, "page.html");
    fs.writeFileSync(file, `<!-- <title>Fake</title> --><script>const s = "<title>Also fake</title>";</script><title>Real &amp; Co</title>`);
    expect(extractTitle(file, "page.html")).toBe("Real & Co");
  });
});
