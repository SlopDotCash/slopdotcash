import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listPrototypes } from "../src/prototypes.ts";

describe("listPrototypes", () => {
  it("lists an uppercase INDEX.HTML first", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "proto-index-"));
    fs.mkdirSync(path.join(root, "prototype"));
    fs.writeFileSync(path.join(root, "prototype", "INDEX.HTML"), "<title>Home</title>");
    fs.writeFileSync(path.join(root, "prototype", "0aaa.html"), "<title>Aaa</title>");
    expect(listPrototypes(root, 1).files.map((f) => f.file)).toEqual(["INDEX.HTML", "0aaa.html"]);
  });
});
