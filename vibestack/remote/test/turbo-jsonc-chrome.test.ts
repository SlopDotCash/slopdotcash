import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { turboPassesChrome } from "../cli.ts";

const dirWith = (name: string, text: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-turbo-"));
  fs.writeFileSync(path.join(dir, name), text);
  return dir;
};

describe("turboPassesChrome", () => {
  it("reads a strict turbo.jsonc", () => {
    expect(turboPassesChrome(dirWith("turbo.jsonc", '{\n  // strict by default\n  "tasks": {}\n}\n'))).toBe(false);
    expect(turboPassesChrome(dirWith("turbo.jsonc", '{ "globalPassThroughEnv": ["CHROME"], }'))).toBe(true);
    expect(turboPassesChrome(dirWith("turbo.json", '{ "envMode": "loose" }'))).toBe(true);
    expect(turboPassesChrome(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-turbo-")))).toBe(true);
  });
});
