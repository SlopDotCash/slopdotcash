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

describe("test-fingerprint byte order mark manifest", () => {
  test("fingerprints a package whose package.json starts with a byte order mark", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-test-fingerprint-bom-"));
    try {
      fs.writeFileSync(path.join(root, "package.json"), "\uFEFF{\"name\":\"probe-root\",\"private\":true}\n");
      const rec = createRecorder();
      const code = await runCli({
        argv: ["test-fingerprint", ".", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: rec.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly package: string; readonly fingerprint: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data.package).toBe(".");
      expect(typeof parsed.data.fingerprint).toBe("string");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("still refuses a byte order mark manifest that is not a JSON object", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-test-fingerprint-bom-bad-"));
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "probe-root", private: true }));
      fs.mkdirSync(path.join(root, "array-manifest"), { recursive: true });
      fs.writeFileSync(path.join(root, "array-manifest", "package.json"), "\uFEFF[]\n");
      const rec = createRecorder();
      const code = await runCli({
        argv: ["test-fingerprint", "array-manifest", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: rec.io,
      });
      expect(code).toBe(1);
      expect(JSON.parse(rec.out()) as unknown).toEqual({
        ok: false,
        command: "test-fingerprint",
        error: "array-manifest/package.json: package.json must contain a JSON object.",
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
