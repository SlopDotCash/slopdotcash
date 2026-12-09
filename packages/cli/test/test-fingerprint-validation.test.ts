import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): {
  readonly io: CliIo;
  readonly out: () => string;
  readonly err: () => string;
} {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

function createWorkspaceFixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-test-fingerprint-"));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "probe-root", private: true }));
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(path.join(root, "src", "root.ts"), "export const rootValue = 1;\n");
  return root;
}

describe("test-fingerprint argument, path containment, and manifest validation", () => {
  test("refuses empty or whitespace-only package directory arguments with exit code 2 instead of fingerprinting rootDir", async () => {
    const root = createWorkspaceFixture();
    try {
      for (const raw of ["", "   ", "\t\n"]) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["test-fingerprint", raw, "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "test-fingerprint",
          error: "Name one package directory, such as apps/points or .",
        });
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("resolves relative package directories against ctx.cwd and trims surrounding whitespace", async () => {
    const root = createWorkspaceFixture();
    try {
      const subDir = path.join(root, "packages", "sub");
      fs.mkdirSync(path.join(subDir, "src"), { recursive: true });
      fs.writeFileSync(path.join(subDir, "package.json"), JSON.stringify({ name: "@probe/sub", private: true }));
      fs.writeFileSync(path.join(subDir, "src", "sub.ts"), "export const subValue = 2;\n");

      const rootRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", ".", "--json"], commands, rootDir: root, cwd: root, io: rootRec.io })).toBe(0);
      const rootPayload = JSON.parse(rootRec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string };
      };

      const fromSubRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", ".", "--json"], commands, rootDir: root, cwd: subDir, io: fromSubRec.io })).toBe(0);
      const fromSubPayload = JSON.parse(fromSubRec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string };
      };
      expect(fromSubPayload.data.package).toBe("packages/sub");
      expect(fromSubPayload.data.receipt).toBe("packages/sub/.cache/test-result-normal.json");
      expect(fromSubPayload.data.fingerprint).not.toBe(rootPayload.data.fingerprint);

      const trimmedRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "  packages/sub  ", "--json"], commands, rootDir: root, cwd: root, io: trimmedRec.io })).toBe(0);
      const trimmedPayload = JSON.parse(trimmedRec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string };
      };
      expect(trimmedPayload.data).toEqual(fromSubPayload.data);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("refuses out-of-repository paths and symlinks escaping rootDir while allowing ..-prefixed in-repo directories", async () => {
    const root = createWorkspaceFixture();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-outside-pkg-"));
    try {
      fs.writeFileSync(path.join(outside, "package.json"), JSON.stringify({ name: "outside-pkg", private: true }));
      fs.symlinkSync(outside, path.join(root, "escape-dir"));
      fs.symlinkSync(path.join(outside, "missing-sub"), path.join(root, "broken-escape"));

      const escapedManifestDir = path.join(root, "escaped-manifest");
      fs.mkdirSync(escapedManifestDir, { recursive: true });
      fs.symlinkSync(path.join(outside, "package.json"), path.join(escapedManifestDir, "package.json"));

      const relOutside = path.relative(root, outside);
      for (const target of [relOutside, outside, "escape-dir", "broken-escape", "escaped-manifest"]) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["test-fingerprint", target, "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: rec.io,
        });
        expect(code).toBe(2);
        const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly error: string };
        expect(payload.ok).toBe(false);
        expect(payload.error).toContain("outside the repository");
      }

      const dotPrefixed = path.join(root, "..in-repo-pkg");
      fs.mkdirSync(dotPrefixed, { recursive: true });
      fs.writeFileSync(path.join(dotPrefixed, "package.json"), JSON.stringify({ name: "dot-prefixed", private: true }));
      const dotRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "..in-repo-pkg", "--json"], commands, rootDir: root, cwd: root, io: dotRec.io })).toBe(0);
      const dotPayload = JSON.parse(dotRec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string };
      };
      expect(dotPayload.data.package).toBe("..in-repo-pkg");
      expect(dotPayload.data.receipt).toBe("..in-repo-pkg/.cache/test-result-normal.json");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test("refuses file targets, directory package.json, and circular symlinks with exit code 2 instead of crashing", async () => {
    const root = createWorkspaceFixture();
    try {
      fs.mkdirSync(path.join(root, "dir-manifest", "package.json"), { recursive: true });
      const dirManifestRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "dir-manifest", "--json"], commands, rootDir: root, cwd: root, io: dirManifestRec.io })).toBe(2);
      expect(JSON.parse(dirManifestRec.out()) as unknown).toEqual({
        ok: false,
        command: "test-fingerprint",
        error: "dir-manifest has no package.json.",
      });

      const fileRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "package.json", "--json"], commands, rootDir: root, cwd: root, io: fileRec.io })).toBe(2);
      expect(JSON.parse(fileRec.out()) as unknown).toEqual({
        ok: false,
        command: "test-fingerprint",
        error: "package.json is not a package directory.",
      });

      fs.symlinkSync("loop", path.join(root, "loop"));
      const loopRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "loop", "--json"], commands, rootDir: root, cwd: root, io: loopRec.io })).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("refuses non-object and malformed package.json manifests with relative paths and without TypeError crashes", async () => {
    const root = createWorkspaceFixture();
    try {
      for (const [pkgName, content] of [
        ["array-manifest", "[]\n"],
        ["null-manifest", "null\n"],
        ["string-manifest", '"not-an-object"\n'],
      ] as const) {
        fs.mkdirSync(path.join(root, pkgName), { recursive: true });
        fs.writeFileSync(path.join(root, pkgName, "package.json"), content);
        const rec = createRecorder();
        expect(await runCli({ argv: ["test-fingerprint", pkgName, "--json"], commands, rootDir: root, cwd: root, io: rec.io })).toBe(1);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "test-fingerprint",
          error: `${pkgName}/package.json: package.json must contain a JSON object.`,
        });
      }

      fs.mkdirSync(path.join(root, "bad-json"), { recursive: true });
      fs.writeFileSync(path.join(root, "bad-json", "package.json"), "{broken\n");
      const badJsonRec = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "bad-json", "--json"], commands, rootDir: root, cwd: root, io: badJsonRec.io })).toBe(1);
      const badJsonPayload = JSON.parse(badJsonRec.out()) as { readonly ok: boolean; readonly error: string };
      expect(badJsonPayload.ok).toBe(false);
      expect(badJsonPayload.error.startsWith("bad-json/package.json: invalid JSON (")).toBe(true);
      expect(badJsonPayload.error.includes(root)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
