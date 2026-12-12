import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { runEmulateCommand } from "../cli.ts";

it("keeps captures of one path with different queries in different files", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emu-capture-"));
  let page = 0;
  const fetchImpl = (async () => {
    page += 1;
    return new Response(JSON.stringify({ page }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    for (const query of ["?page=1", "?page=2"]) {
      const code = await runEmulateCommand(
        ["capture", "--service", "demo", "--url", `https://api.example.test/items${query}`, "--json"],
        root,
        { stdout: () => undefined, stderr: () => undefined, fetchImpl },
      );
      expect(code).toBe(0);
    }
    const dir = path.join(root, "emulators", "captures", "demo");
    const files = fs.readdirSync(dir).sort();
    expect(files).toHaveLength(2);
    const bodies = files.map((file) => fs.readFileSync(path.join(dir, file), "utf8"));
    expect(bodies.some((body) => body.includes("page=1"))).toBe(true);
    expect(bodies.some((body) => body.includes("page=2"))).toBe(true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
