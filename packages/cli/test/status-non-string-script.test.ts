import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("status script listing", () => {
  test("lists only scripts whose value is a string", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-script-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "whole", "package.json"),
        JSON.stringify({ name: "@repo/whole", scripts: { build: 123, check: null, test: "vitest run" } }),
      );
      const out: string[] = [];
      const io: CliIo = { writeOut: (text) => out.push(text), writeErr: () => undefined };
      expect(
        await runCli({ argv: ["status", "--package", "@repo/whole", "--json"], commands, rootDir: scratch, cwd: scratch, io }),
      ).toBe(0);
      const parsed = JSON.parse(out.join("")) as {
        readonly data: { readonly packages: readonly { readonly scripts: readonly string[] }[] };
      };
      expect(parsed.data.packages[0]?.scripts).toEqual(["test"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
