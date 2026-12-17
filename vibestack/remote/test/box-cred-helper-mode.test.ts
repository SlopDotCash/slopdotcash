import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { githubCredConfig } from "../box.ts";

describe("githubCredConfig helper mode", () => {
  it("tightens an existing helper left world-writable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cred-helper-"));
    githubCredConfig("token", root);
    const helper = path.join(root, "github-cred.sh");
    fs.chmodSync(helper, 0o777);
    githubCredConfig("token", root);
    expect(fs.statSync(helper).mode & 0o777).toBe(0o700);
  });
});
