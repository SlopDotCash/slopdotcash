import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("qa padded --evidence", () => {
  test("records the evidence directory a padded --evidence names", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-padded-evidence-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
      git("-c", "init.defaultBranch=develop", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
      fs.mkdirSync(path.join(root, "spec"), { recursive: true });
      fs.writeFileSync(path.join(root, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
      git("add", "-A");
      git("commit", "-q", "-m", "init");
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["qa", "record", "--story", "Manual check", "--status", "pass", "--evidence", " evidence/manual ", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: recorder.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly data: { readonly receipt: { readonly evidenceDir?: string } };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.receipt.evidenceDir).toBe("evidence/manual");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("preserves an existing evidence directory whose name has literal padding", async () => {
    for (const evidence of ["bundle ", " bundle"]) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-literal-evidence-"));
      try {
        const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
        git("-c", "init.defaultBranch=develop", "init", "-q");
        git("config", "user.email", "test@example.com");
        git("config", "user.name", "Test");
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
        fs.mkdirSync(path.join(root, "spec"), { recursive: true });
        fs.writeFileSync(path.join(root, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
        fs.mkdirSync(path.join(root, evidence));
        git("add", "-A");
        git("commit", "-q", "-m", "init");
        const recorder = createRecorder();
        const code = await runCli({
          argv: ["qa", "record", "--story", "Manual check", "--status", "pass", "--evidence", evidence, "--json"],
          commands, rootDir: root, cwd: root, io: recorder.io,
        });
        expect(code).toBe(0);
        const payload = JSON.parse(recorder.out()) as { readonly data: { readonly receipt: { readonly evidenceDir?: string } } };
        expect(payload.data.receipt.evidenceDir).toBe(evidence);
      } finally { fs.rmSync(root, { recursive: true, force: true }); }
    }
  });

  test("refuses a whitespace-only --evidence instead of forwarding an empty string", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-blank-evidence-"));
    try {
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["qa", "record", "--story", "Manual check", "--status", "pass", "--evidence", " ", "--json"],
        commands, rootDir: root, cwd: root, io: recorder.io,
      });
      expect(code).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  test("records the note and status a padded --note and --status name", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-padded-note-status-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
      git("-c", "init.defaultBranch=develop", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
      fs.mkdirSync(path.join(root, "spec"), { recursive: true });
      fs.writeFileSync(path.join(root, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
      git("add", "-A");
      git("commit", "-q", "-m", "init");
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["qa", "record", "--story", "Manual check", "--status", " pass ", "--note", " checked on device ", "--json"],
        commands, rootDir: root, cwd: root, io: recorder.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(recorder.out()) as { readonly data: { readonly receipt: { readonly status?: string; readonly note?: string } } };
      expect(payload.data.receipt.status).toBe("pass");
      expect(payload.data.receipt.note).toBe("checked on device");
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
