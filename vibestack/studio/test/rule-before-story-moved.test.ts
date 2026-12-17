import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { manifestOf } from "../src/doc.ts";

describe("manifestOf", () => {
  it("an unchanged rule before the first story has not moved", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-studio-"));
    const text = "### Rule one\n\nprose\n\n## Story\n\n### Rule two\n\nmore\n";
    const manifest = manifestOf(root, { "spec/a.md": text }, { "spec/a.md": text }, {});
    expect(manifest.changes).toEqual([]);
  });
});
