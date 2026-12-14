import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nonTsExploreInputs } from "../../explore.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("nonTsExploreInputs page directory", () => {
  it("fingerprints the assets beside a page under a ..foo directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-explore-dotdot-"));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, "..foo"));
    fs.writeFileSync(path.join(root, "..foo", "index.html"), "<html></html>\n");
    const asset = path.join(root, "..foo", "data.bin");
    fs.writeFileSync(asset, "one\n");
    const plan = { owner: { lang: "rust" }, isTsLike: false, page: "..foo/index.html" } as never;
    const before = nonTsExploreInputs(root, plan, "normal");
    expect(before).toBeDefined();
    fs.writeFileSync(asset, "two, longer\n");
    expect(nonTsExploreInputs(root, plan, "normal")).not.toBe(before);
  });
});
