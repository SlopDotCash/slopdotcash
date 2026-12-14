import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { verifyPageFiles } from "../pack-page.ts";

test("a manifest entry naming a directory is refused, not copied as a file", () => {
  const page = fs.mkdtempSync(path.join(os.tmpdir(), "pack-page-"));
  fs.writeFileSync(path.join(page, "index.html"), "<!doctype html>");
  fs.mkdirSync(path.join(page, "assets"));
  fs.writeFileSync(page + ".files.json", JSON.stringify(["index.html", "assets"]));
  expect(() => verifyPageFiles(page)).toThrow("lists a directory as a file: assets");
});
