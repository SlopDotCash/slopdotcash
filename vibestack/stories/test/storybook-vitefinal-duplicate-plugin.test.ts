import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defineMain } from "../storybook.ts";

describe("defineMain viteFinal", () => {
  it("does not add the stories plugin twice", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-storybook-"));
    const dir = join(root, ".storybook");
    mkdirSync(dir);
    const main = defineMain(dir);
    const once = main.viteFinal({ plugins: [] as unknown[] });
    const twice = main.viteFinal(once);
    const names = (twice.plugins ?? []).map((plugin) => (plugin as { name?: string }).name);
    expect(names.filter((name) => name === "vibestack-stories")).toHaveLength(1);
  });
});
