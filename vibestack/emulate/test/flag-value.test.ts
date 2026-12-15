import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEmulateCommand } from "../cli.ts";

describe("emulate capture flags", () => {
  it("refuses a value flag whose next word is another flag, instead of taking it as the value", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-emulate-"));
    let fetched = 0;
    const errors: string[] = [];
    const code = await runEmulateCommand(
      ["capture", "--service", "--json", "--url", "https://example.test/items"],
      root,
      {
        stdout: (chunk) => errors.push(chunk),
        stderr: (chunk) => errors.push(chunk),
        fetchImpl: (async () => { fetched++; return new Response("{}"); }) as typeof fetch,
      },
    );
    expect(code).toBe(2);
    expect(fetched).toBe(0);
    expect(errors.join("")).toContain("--service requires a value");
  });

  it("refuses a value flag followed by the terminator or an unknown flag", async () => {
    for (const next of ["--", "--help", "--bogus"]) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-emulate-"));
      const errors: string[] = [];
      const code = await runEmulateCommand(["capture", "--service", next, "--url", "https://example.test/items"], root, {
        stdout: (chunk) => errors.push(chunk),
        stderr: (chunk) => errors.push(chunk),
        fetchImpl: (async () => new Response("{}")) as typeof fetch,
      });
      expect(code).toBe(2);
      expect(errors.join("")).toContain("--service requires a value");
    }
  });
});
