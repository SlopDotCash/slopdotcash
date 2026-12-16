import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findProjectTokensFile } from "../src/preview.ts";

describe("findProjectTokensFile", () => {
  it("skips a configured tokens path that is a directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-tokens-"));
    fs.mkdirSync(path.join(root, "tokens-dir"));
    fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({ tokens: "tokens-dir" }));
    fs.writeFileSync(path.join(root, "tokens.json"), "{}");
    expect(findProjectTokensFile(root)).toBe(path.join(root, "tokens.json"));
  });
  it("still prefers a configured tokens file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-tokens-"));
    fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({ tokens: "mine.json" }));
    fs.writeFileSync(path.join(root, "mine.json"), "{}");
    fs.writeFileSync(path.join(root, "tokens.json"), "{}");
    expect(findProjectTokensFile(root)).toBe(path.join(root, "mine.json"));
  });
});
