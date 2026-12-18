import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("status with BOM-prefixed manifests", () => {
  test("lists a package whose package.json starts with a UTF-8 BOM", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), `\uFEFF${JSON.stringify({ name: "probe-root" })}`);
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - 'packages/*'\n");
      fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "whole", "package.json"),
        `\uFEFF${JSON.stringify({ name: "@repo/whole", scripts: { check: "echo whole" } })}`,
      );
      const out: string[] = [];
      const io: CliIo = { writeOut: (text) => out.push(text), writeErr: () => undefined };
      expect(await runCli({ argv: ["status", "--package", "@repo/whole", "--json"], commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
      const payload = JSON.parse(out.join("")) as {
        readonly data: { readonly project: string; readonly packages: readonly { readonly name: string; readonly scripts: readonly string[] }[] };
      };
      expect(payload.data.project).toBe("probe-root");
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.scripts])).toEqual([["@repo/whole", ["check"]]]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
