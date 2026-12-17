import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordPageFiles, verifyPageFiles } from "../pack-page.ts";

describe("recordPageFiles", () => {
  it("refuses a bundle entry outside the page before writing the manifest", () => {
    const page = mkdtempSync(join(tmpdir(), "vibestack-page-"));
    expect(() => recordPageFiles(page, ["index.html", "../evil.js"], "")).toThrow(/Invalid Studio page build manifest/);
    expect(existsSync(`${page}.files.json`)).toBe(false);
    expect(() => recordPageFiles(page, ["assets/app.js"], "")).toThrow(/Invalid Studio page build manifest/);
  });

  it("records a valid bundle that then verifies", () => {
    const page = mkdtempSync(join(tmpdir(), "vibestack-page-"));
    writeFileSync(join(page, "index.html"), "<html></html>");
    mkdirSync(join(page, "assets"));
    writeFileSync(join(page, "assets", "app.js"), "x");
    recordPageFiles(page, ["index.html", "assets/app.js"], "");
    expect(verifyPageFiles(page)).toEqual(["assets/app.js", "index.html"]);
  });
});
