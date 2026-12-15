import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { chromiumVerificationFiles } from "../../chromium.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "chromium-shell-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
function write(file: string): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "");
  return file;
}
const pw = path.join(root, "node_modules", "playwright");
write(path.join(pw, "package.json"));
fs.writeFileSync(path.join(pw, "package.json"), JSON.stringify({ name: "playwright", version: "0.0.0" }));
const core = path.join(root, "node_modules", "playwright-core");
write(path.join(core, "browsers.json"));
write(path.join(core, "index.js"));
fs.writeFileSync(path.join(core, "package.json"), JSON.stringify({ name: "playwright-core", version: "0.0.0", main: "index.js" }));
const browsers = path.join(root, "browsers");
const full = write(path.join(browsers, "chromium-111", "chrome-linux", "chrome"));
const stale = write(path.join(browsers, "chromium_headless_shell-999", "chrome-linux", "headless_shell"));

describe("the headless shell beside a full Chromium", () => {
  it("is not a shell of another revision", () => {
    expect(chromiumVerificationFiles("shell", full, root)).toBeUndefined();
  });
  it("is the shell of the same revision when it is there", () => {
    const shell = write(path.join(browsers, "chromium_headless_shell-111", "chrome-linux", "headless_shell"));
    expect(chromiumVerificationFiles("shell", full, root)).toEqual([shell]);
    expect(stale).toContain("999");
  });
});
