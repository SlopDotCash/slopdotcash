import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("status with a byte-order-marked manifest", () => {
  test("lists a package whose package.json starts with a byte order mark", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "marked"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "marked", "package.json"), `\uFEFF${JSON.stringify({ name: "@repo/marked", scripts: { check: "echo marked" } })}`);
      const stdout: string[] = [];
      const io: CliIo = { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined };
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
      const payload = JSON.parse(stdout.join("")) as { readonly data: { readonly packages: readonly { readonly name: string }[] } };
      expect(payload.data.packages.map((pkg) => pkg.name)).toEqual(["@repo/marked"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
