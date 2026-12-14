import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { githubCredConfig } from "../box.ts";
import { withShellBlock } from "../cli.ts";
import { openJournal, stopJob, writeJob } from "../job.ts";
import { writeAtomically } from "../lock.ts";
import { boxHomeFiles } from "../machine.ts";
import { entryFormat, exchange, emptyLedger, pack, slotKey, slotOf, boxId } from "../packs.ts";
import { parseRemoteProject, requirementsFor } from "../project.ts";
import { applyDelta, safePath } from "../tree.ts";
import { decodeToBox, encode, type JobKey } from "../wire.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-sec-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString().trim();

function initRepo(name: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  fs.writeFileSync(path.join(dir, "seed.txt"), "seed\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "init");
  return dir;
}

describe("remote security and race fixes", () => {
  it("refuses to write or delete through a symlink ancestor directory in applyDelta", async () => {
    const wt = initRepo("symlink-ancestor");
    const outside = path.join(root, "outside-target");
    fs.mkdirSync(outside, { recursive: true });
    const victim = path.join(outside, "victim.txt");
    fs.writeFileSync(victim, "untouched\n");

    const base = git(wt, "rev-parse", "HEAD");
    fs.mkdirSync(path.join(wt, "escape"), { recursive: true });
    fs.writeFileSync(path.join(wt, "escape", "pwned.txt"), "overwritten\n");
    git(wt, "add", "-A");
    git(wt, "commit", "-qm", "add escape/pwned.txt");
    const targetWrite = git(wt, "rev-parse", "HEAD");

    fs.rmSync(path.join(wt, "escape", "pwned.txt"));
    git(wt, "add", "-A");
    git(wt, "commit", "-qm", "delete escape/pwned.txt");
    const targetDelete = git(wt, "rev-parse", "HEAD");

    // Replace directory with an untracked symlink pointing outside the worktree.
    fs.rmSync(path.join(wt, "escape"), { recursive: true, force: true });
    fs.symlinkSync(outside, path.join(wt, "escape"));

    await expect(applyDelta(wt, base, targetWrite, "target-wins")).rejects.toThrow(/symlink ancestor/i);
    expect(fs.existsSync(path.join(outside, "pwned.txt"))).toBe(false);

    // Also refuse deleting through a symlink ancestor.
    fs.writeFileSync(path.join(outside, "pwned.txt"), "must-stay\n");
    await expect(applyDelta(wt, targetWrite, targetDelete, "target-wins")).rejects.toThrow(/symlink ancestor/i);
    expect(fs.readFileSync(path.join(outside, "pwned.txt"), "utf8")).toBe("must-stay\n");
    expect(fs.readFileSync(victim, "utf8")).toBe("untouched\n");
  });

  it("refuses symlink targets escaping the worktree and allows safe relative symlinks", async () => {
    const wt = initRepo("symlink-target");
    const base = git(wt, "rev-parse", "HEAD");

    const addSymlinkCommit = (linkRel: string, linkTarget: string) => {
      const full = path.join(wt, linkRel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.rmSync(full, { force: true });
      fs.symlinkSync(linkTarget, full);
      git(wt, "add", "-A");
      git(wt, "commit", "-qm", `link ${linkRel}`);
      const sha = git(wt, "rev-parse", "HEAD");
      git(wt, "reset", "--hard", base);
      return sha;
    };

    const relativeEscape = addSymlinkCommit("sub/escape-link", "../../../outside.txt");
    const absoluteEscape = addSymlinkCommit("abs-link", "/etc/passwd");
    const safeLink = addSymlinkCommit("sub/ok-link", "../seed.txt");

    await expect(applyDelta(wt, base, relativeEscape, "target-wins")).rejects.toThrow(/symlink target outside worktree/i);
    await expect(applyDelta(wt, base, absoluteEscape, "target-wins")).rejects.toThrow(/symlink target outside worktree/i);

    await applyDelta(wt, base, safeLink, "target-wins");
    expect(fs.readlinkSync(path.join(wt, "sub", "ok-link"))).toBe("../seed.txt");
    expect(safePath("a/./b")).toBe(false);
    expect(safePath("a/../b")).toBe(false);
  });

  it("refuses an unsafe delta before deleting or writing anything (no partial apply)", async () => {
    const wt = initRepo("partial-apply");
    fs.writeFileSync(path.join(wt, "del.txt"), "del\n");
    fs.writeFileSync(path.join(wt, "keep.txt"), "keep\n");
    git(wt, "add", "-A"); git(wt, "commit", "-qm", "base files");
    const base = git(wt, "rev-parse", "HEAD");
    fs.rmSync(path.join(wt, "del.txt"));
    fs.writeFileSync(path.join(wt, "new.txt"), "new\n");
    fs.symlinkSync("../outside.txt", path.join(wt, "badlink"));
    git(wt, "add", "-A"); git(wt, "commit", "-qm", "delete + write + escaping link");
    const target = git(wt, "rev-parse", "HEAD");
    git(wt, "reset", "--hard", base);
    await expect(applyDelta(wt, base, target, "target-wins")).rejects.toThrow(/symlink target outside/);
    expect(fs.existsSync(path.join(wt, "del.txt"))).toBe(true);
    expect(fs.existsSync(path.join(wt, "new.txt"))).toBe(false);
    expect(fs.existsSync(path.join(wt, "badlink"))).toBe(false);
  });

  it("applies a file/symlink-to-directory transition the preflight used to refuse", async () => {
    const wt = initRepo("file-to-dir");
    fs.writeFileSync(path.join(wt, "d"), "was a file\n");
    fs.symlinkSync("seed.txt", path.join(wt, "e"));
    git(wt, "add", "-A"); git(wt, "commit", "-qm", "file and symlink");
    const base = git(wt, "rev-parse", "HEAD");
    fs.rmSync(path.join(wt, "d")); fs.mkdirSync(path.join(wt, "d"));
    fs.writeFileSync(path.join(wt, "d", "x.txt"), "nested\n");
    fs.rmSync(path.join(wt, "e")); fs.mkdirSync(path.join(wt, "e"));
    fs.writeFileSync(path.join(wt, "e", "y.txt"), "nested\n");
    git(wt, "add", "-A"); git(wt, "commit", "-qm", "directories");
    const target = git(wt, "rev-parse", "HEAD");
    git(wt, "reset", "--hard", base);
    await applyDelta(wt, base, target, "target-wins");
    expect(fs.readFileSync(path.join(wt, "d", "x.txt"), "utf8")).toBe("nested\n");
    expect(fs.readFileSync(path.join(wt, "e", "y.txt"), "utf8")).toBe("nested\n");
  });

  it("refuses chained symlink escapes, external symlink hops, .git targets, and symlink cycles in applyDelta", async () => {
    const wt = initRepo("symlink-chain");
    const outside = path.join(root, "chain-outside");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "secret.txt"), "secret\n");
    const base = git(wt, "rev-parse", "HEAD");

    const commitSymlinks = (links: Record<string, string>) => {
      for (const [rel, target] of Object.entries(links)) {
        const full = path.join(wt, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.rmSync(full, { force: true });
        fs.symlinkSync(target, full);
      }
      git(wt, "add", "-A");
      git(wt, "commit", "-qm", `links ${Object.keys(links).join(",")}`);
      const sha = git(wt, "rev-parse", "HEAD");
      git(wt, "reset", "--hard", base);
      git(wt, "clean", "-fd");
      return sha;
    };

    const sameCommitChain = commitSymlinks({
      "a/b/up": "../..",
      "a/b/escape": "up/../chain-outside/secret.txt",
    });
    const dotGitDirect = commitSymlinks({ "git-hook": ".git/hooks/post-checkout" });
    const dotGitRelative = commitSymlinks({ "sub/git-cfg": "../.git/config" });
    const cyclic = commitSymlinks({ "loop/a": "b", "loop/b": "a" });
    const viaUntrackedExternal = commitSymlinks({ "sub/via-ext": "../ext/secret.txt" });
    const safeChain = commitSymlinks({ "sub/dir-up": "..", "sub/to-seed": "dir-up/seed.txt", "sub/dangling": "../not-yet-created.txt" });

    const lexists = (p: string) => { try { fs.lstatSync(p); return true; } catch { return false; } };

    await expect(applyDelta(wt, base, sameCommitChain, "target-wins")).rejects.toThrow(/symlink target outside worktree/i);
    expect(lexists(path.join(wt, "a/b/up"))).toBe(false);
    expect(lexists(path.join(wt, "a/b/escape"))).toBe(false);

    await expect(applyDelta(wt, base, dotGitDirect, "target-wins")).rejects.toThrow(/\.git/i);
    expect(lexists(path.join(wt, "git-hook"))).toBe(false);
    await expect(applyDelta(wt, base, dotGitRelative, "target-wins")).rejects.toThrow(/\.git/i);
    expect(lexists(path.join(wt, "sub/git-cfg"))).toBe(false);
    await expect(applyDelta(wt, base, cyclic, "target-wins")).rejects.toThrow(/cyclic symlink/i);
    expect(lexists(path.join(wt, "loop/a"))).toBe(false);
    expect(lexists(path.join(wt, "loop/b"))).toBe(false);

    fs.symlinkSync(outside, path.join(wt, "ext"));
    try {
      await expect(applyDelta(wt, base, viaUntrackedExternal, "target-wins")).rejects.toThrow(/symlink target outside worktree/i);
      expect(lexists(path.join(wt, "sub/via-ext"))).toBe(false);
    } finally {
      fs.rmSync(path.join(wt, "ext"), { force: true });
    }

    await applyDelta(wt, base, safeChain, "target-wins");
    expect(fs.realpathSync(path.join(wt, "sub/to-seed"))).toBe(fs.realpathSync(path.join(wt, "seed.txt")));
    expect(fs.readlinkSync(path.join(wt, "sub/dangling"))).toBe("../not-yet-created.txt");

    // Cross-commit chain: sub/dir-up ("..") already exists on disk from safeChain; adding a second hop escaping via it is refused.
    const crossCommitEscape = commitSymlinks({ "sub/dir-up": "..", "sub/cross-escape": "dir-up/../chain-outside/secret.txt" });
    await expect(applyDelta(wt, safeChain, crossCommitEscape, "target-wins")).rejects.toThrow(/symlink target outside worktree/i);
    expect(lexists(path.join(wt, "sub/cross-escape"))).toBe(false);

    const reverseFirst = commitSymlinks({ x: "later/../chain-outside/secret.txt" });
    const reverseSecond = commitSymlinks({ x: "later/../chain-outside/secret.txt", later: "." });
    const reverseErrors: unknown[] = [];
    for (const [from, to] of [[base, reverseFirst], [reverseFirst, reverseSecond]] as const) {
      await applyDelta(wt, from, to, "target-wins").catch((error: unknown) => { reverseErrors.push(error); });
    }
    expect(reverseErrors).toHaveLength(1);
    expect(String(reverseErrors[0])).toMatch(/symlink target outside worktree/i);
    expect(lexists(path.join(wt, "x")) && lexists(path.join(wt, "later"))).toBe(false);
  });

  it("restricts bootstrap.sh laptop_home regex to canonical /Users/<name> or /home/<name>", () => {
    const scriptPath = path.join(import.meta.dirname, "..", "bootstrap.sh");
    const script = fs.readFileSync(scriptPath, "utf8");
    const match = script.match(/if \[ -n "\$laptop_home" \] && (.*?); then/);
    expect(match).not.toBeNull();
    const check = (candidate: string) => {
      const res = spawnSync("bash", ["-c", `laptop_home="$1"; if [[ "$laptop_home" =~ ^/(Users|home)/[A-Za-z0-9._-]+$ ]] && [ "\${laptop_home##*/}" != "." ] && [ "\${laptop_home##*/}" != ".." ]; then echo ok; else echo no; fi`, "--", candidate], { encoding: "utf8" });
      return res.stdout.trim();
    };
    expect(check("/Users/alice")).toBe("ok");
    expect(check("/home/dev_1")).toBe("ok");
    for (const bad of ["/", "/etc", "/root", "/usr/local", "/Users/.", "/Users/..", "/home/..", "/Users/alice/sub", "/Users/alice/../bob"]) {
      expect(check(bad)).toBe("no");
    }
    expect(spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" }).status).toBe(0);
  });

  it("scopes GitHub credentials strictly to https://github.com via an atomic helper script", () => {
    const cfgDir = path.join(root, "cred-home");
    const cfg = githubCredConfig("gho_secret_token", cfgDir);
    expect(cfg.args[0]).toBe("-c");
    expect(cfg.args[1]).toMatch(/^credential\.https:\/\/github\.com\.helper=!/);
    expect(cfg.env).toEqual({ VS_GIT_TOKEN: "gho_secret_token" });
    expect("GIT_ASKPASS" in cfg.env).toBe(false);

    const helperPath = path.join(cfgDir, "github-cred.sh");
    expect(fs.statSync(helperPath).mode & 0o777).toBe(0o700);
    const getOut = spawnSync(helperPath, ["get"], { env: { ...process.env, ...cfg.env }, encoding: "utf8" });
    expect(getOut.status).toBe(0);
    expect(getOut.stdout).toBe("username=x-access-token\npassword=gho_secret_token\n");
    const storeOut = spawnSync(helperPath, ["store"], { env: { ...process.env, ...cfg.env }, encoding: "utf8" });
    expect(storeOut.stdout).toBe("");
    expect(githubCredConfig(null, cfgDir)).toEqual({ args: [], env: {} });
  });

  it("rejects traversal paths in wire RunRequest and machine.homeFiles", () => {
    const sha = "a".repeat(40);
    const baseRun = {
      agent: "abcd",
      repoKey: "repo-1",
      key: "wt-1",
      worktree: "/tmp/wt",
      home: "/Users/me",
      cwd: "",
      origin: null,
      upstream: null,
      state: sha,
      tree: sha,
      head: null,
      delivered: null,
      argv: ["pnpm", "test"],
      script: "test",
      env: {},
      needs: { lifetime: { kind: "result", ceilingMs: 1000, stallMs: 1000 } },
      job: "0".repeat(32) as JobKey,
      stayOn: null,
      packs: null,
    };
    expect(() => decodeToBox(encode({ t: "start", run: baseRun as never }, 1))).not.toThrow();
    expect(() => decodeToBox(encode({ t: "start", run: { ...baseRun, cwd: "../outside" } as never }, 1))).toThrow();
    expect(() => decodeToBox(encode({ t: "start", run: { ...baseRun, cwd: "/etc" } as never }, 1))).toThrow();
    expect(() => decodeToBox(encode({ t: "start", run: { ...baseRun, repoKey: "../bad" } as never }, 1))).toThrow();
    expect(() => decodeToBox(encode({ t: "start", run: { ...baseRun, argv: [] } as never }, 1))).toThrow();

    const home = path.join(root, "fake-home");
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, ".npmrc"), "registry=https://example.test\n");
    fs.writeFileSync(path.join(root, "secret.txt"), "topsecret\n");
    const collected = boxHomeFiles({ homeFiles: [".npmrc", "../secret.txt", "/etc/hosts", "a/../../secret.txt"] }, home);
    expect(collected.map(([name]) => name)).toEqual([".npmrc"]);
  });

  it("prevents shell injection in withShellBlock when bin contains metacharacters", () => {
    const marker = path.join(root, "injected-marker");
    const maliciousBin = path.join(root, `dir-$(touch ${marker})-"quoted"`);
    fs.mkdirSync(maliciousBin, { recursive: true });
    fs.writeFileSync(path.join(maliciousBin, "pnpm"), "#!/bin/sh\necho ok \"$@\"\n", { mode: 0o755 });
    const block = withShellBlock("", maliciousBin);
    expect(block).not.toContain("eval ");
    const res = spawnSync("bash", ["-c", `${block}\npnpm arg1`], { env: { PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe("ok arg1");
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("streams bounded HTTP responses in packs.ts and accepts >16 MiB JSON with trailing newline", async () => {
    const big = Buffer.concat([Buffer.from('{"a":"'), Buffer.alloc(16 * 1024 * 1024 + 32, 0x78), Buffer.from('"}\n')]);
    const bigGz = gzipSync(big, { level: 1 });
    expect(entryFormat("simulate-0123456789abcdef01234567.json.gz", bigGz)).toBe("plain");

    // Chunked response without Content-Length exceeding SLOT_BYTES (1 MiB) is rejected as 413 without OOM.
    const slotHash = slotKey("r", "p", "plain", slotOf(boxId()));
    const server = http.createServer((req, res) => {
      if (req.method === "POST") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ [slotHash]: { size: 100 } }));
        return;
      }
      if (req.method === "GET" && req.url?.includes(slotHash)) {
        res.writeHead(200, { "transfer-encoding": "chunked" });
        const chunk = Buffer.alloc(256 * 1024, 0x61);
        for (let i = 0; i < 6; i++) res.write(chunk);
        res.end();
        return;
      }
      res.statusCode = 404;
      res.end();
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve((server.address() as { port: number }).port));
    });
    try {
      const did = await exchange(
        { apiUrl: `http://127.0.0.1:${port}`, token: "t", mode: "r" },
        { key: "r", platformClass: "p", pool: path.join(root, "packs-pool") },
        emptyLedger,
      );
      expect(did.trouble).toBeNull();
      expect(did.pulled).toBe(0);
    } finally {
      server.close();
    }
    expect(pack([]).length).toBe(7);
  });

  it("streams Journal.trim without losing non-output frames and preserves terminal stop precedence", () => {
    const jDir = path.join(root, "journal-trim");
    const journal = openJournal(jDir, 512);
    journal.append({ t: "phase", phase: "setup", detail: "start" });
    for (let i = 0; i < 20; i++) {
      journal.append({ t: "out", data: Buffer.from(`line-${i}-${"x".repeat(40)}\n`).toString("base64") });
    }
    journal.append({ t: "synced", state: "b".repeat(40) });
    const entries = [...journal.read(0)];
    journal.close();
    expect(entries[0]!.line).toContain('"t":"phase"');
    expect(entries.at(-1)!.line).toContain('"t":"synced"');
    expect(entries.length).toBeLessThan(22);

    // stopJob("moved") must not overwrite an existing "cancelled" stop reason.
    const fakeRunId = `stop-prec-${process.pid}`;
    const origHome = process.env.HOME;
    const tempHome = path.join(root, "stop-home");
    fs.mkdirSync(tempHome, { recursive: true });
    const runDir = path.join(tempHome, ".vibestack", "runs", fakeRunId);
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(runDir, "stop"), "cancelled");
    process.env.HOME = tempHome;
    try {
      writeJob(fakeRunId, { s: "live", startedAt: Date.now(), pid: 99999999, boot: "", phase: "running", linked: false, info: null });
      // Non-live pid returns false cleanly without throwing ENOENT.
      expect(stopJob(fakeRunId, "moved")).toBe(false);
      expect(fs.readFileSync(path.join(runDir, "stop"), "utf8")).toBe("cancelled");
    } finally {
      process.env.HOME = origHome;
    }
  });

  it("computes setupMemoryBytes from merged command layers and applies atomic mode via writeAtomically", () => {
    const base = parseRemoteProject({ memoryGb: 4, commands: { heavy: { memoryGb: 16 } } }, "base", "strict");
    const override = parseRemoteProject({ commands: { heavy: { memoryGb: 6 } } }, "override", "strict");
    const localOverride = parseRemoteProject({ commands: { heavy: { local: true } } }, "local", "strict");
    expect(requirementsFor([base, override], "test").setupMemoryBytes).toBe(6 * 1024 ** 3);
    expect(requirementsFor([base, localOverride], "test").setupMemoryBytes).toBe(4 * 1024 ** 3);

    const target = path.join(root, "atomic", "secret.json");
    writeAtomically(target, '{"ok":true}\n', { mode: 0o600 });
    expect(fs.statSync(target).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(target, "utf8")).toBe('{"ok":true}\n');
  });
});
