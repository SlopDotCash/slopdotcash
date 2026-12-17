import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("remote shim CRLF gitdir files", () => {
  it("detects an opted-in worktree whose gitdir and commondir use CRLF", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shim-crlf-"));
    const repo = path.join(root, "repo");
    const gitdir = path.join(root, "gitdir");
    const common = path.join(root, "common");
    const bin = path.join(root, "bin");
    for (const dir of [repo, gitdir, common, bin]) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(repo, ".git"), "gitdir: ../gitdir\r\n");
    fs.writeFileSync(path.join(gitdir, "commondir"), "../common\r\n");
    fs.writeFileSync(path.join(common, "vibestack-remote.json"), "{}\n");
    const cli = path.join(root, "cli.mjs");
    fs.writeFileSync(cli, "console.log(process.env.VIBESTACK_REMOTE_COMMON); console.log(process.argv.slice(2).join(' '));\n");
    const shimSource = fs.readFileSync(new URL("../shim.sh", import.meta.url), "utf8")
      .replace("__NODE__", process.execPath).replace("__CLI__", cli);
    const shim = path.join(bin, "pnpm");
    fs.writeFileSync(shim, shimSource, { mode: 0o755 });
    const out = execFileSync(shim, ["--version"], {
      cwd: repo, encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}`, VIBESTACK_REMOTE: "1" },
    });
    expect(out).toContain(common);
    expect(out).toContain("exec pnpm --version");
  });
});
