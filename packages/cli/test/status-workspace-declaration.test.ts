import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly data?: {
    readonly packages: readonly { readonly name: string; readonly path: string }[];
  };
}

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

function writePackage(scratch: string, dir: string, name: string): void {
  fs.mkdirSync(path.join(scratch, dir), { recursive: true });
  fs.writeFileSync(path.join(scratch, dir, "package.json"), JSON.stringify({ name }));
}

async function statusPaths(scratch: string): Promise<readonly string[]> {
  const rec = createRecorder();
  expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
  const payload = JSON.parse(rec.out()) as StatusPayload;
  expect(payload.ok).toBe(true);
  return (payload.data?.packages ?? []).map((pkg) => pkg.path);
}

describe("status workspace declaration", () => {
  test("an explicitly empty pnpm-workspace.yaml packages list means no workspace packages", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-ws-empty-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages: []\n");
      writePackage(scratch, "apps/app", "@repo/app");
      writePackage(scratch, "packages/cli", "@repo/cli");
      expect(await statusPaths(scratch)).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("reads workspace globs from the root package.json workspaces field", async () => {
    for (const workspaces of [["tools/*"], { packages: ["tools/*"] }] as const) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-ws-pkg-"));
      try {
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root", workspaces }));
        writePackage(scratch, "tools/cli", "@repo/tools-cli");
        writePackage(scratch, "apps/app", "@repo/app");
        expect(await statusPaths(scratch)).toEqual(["tools/cli"]);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });

  test("a pnpm-workspace.yaml without a packages key does not hide package.json workspaces", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-ws-mixed-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "package.json"),
        JSON.stringify({ name: "probe-root", workspaces: ["tools/*"] }),
      );
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "onlyBuiltDependencies:\n  - esbuild\n");
      writePackage(scratch, "tools/cli", "@repo/tools-cli");
      writePackage(scratch, "apps/app", "@repo/app");
      expect(await statusPaths(scratch)).toEqual(["tools/cli"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
