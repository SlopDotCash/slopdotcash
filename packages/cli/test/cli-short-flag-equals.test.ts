import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("CLI short string flags", () => {
  test("reads a short flag value written with an equals sign", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-short-equals-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "whole", "package.json"),
        JSON.stringify({ name: "@repo/whole", scripts: { test: "vitest run" } }),
      );
      for (const argv of [
        ["status", "-p=@repo/whole", "--json"],
        ["status", "-p", "@repo/whole", "--json"],
        ["status", "--package=@repo/whole", "--json"],
      ]) {
        const out: string[] = [];
        const io: CliIo = { writeOut: (text) => out.push(text), writeErr: () => undefined };
        expect(await runCli({ argv, commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
        const parsed = JSON.parse(out.join("")) as {
          readonly data: { readonly packages: readonly { readonly name: string }[] };
        };
        expect(parsed.data.packages.map((pkg) => pkg.name)).toEqual(["@repo/whole"]);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
