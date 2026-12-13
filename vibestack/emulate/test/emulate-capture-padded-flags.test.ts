import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEmulateCommand } from "../cli.ts";

describe("emulate capture padded flags", () => {
  it("trims a padded service, url and method instead of sending them as written", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "emulate-padded-"));
    const seen: { url?: string; method?: string } = {};
    const out: string[] = [];
    const code = await runEmulateCommand(
      ["capture", "--service", " svc ", "--url", " https://example.test/items ", "--method", " get ", "--json"],
      root,
      {
        stdout: (chunk) => out.push(chunk),
        stderr: () => {},
        fetchImpl: (input, init) => {
          seen.url = String(input);
          seen.method = init?.method;
          return Promise.resolve(new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } }));
        },
      },
    );
    expect(code).toBe(0);
    expect(seen).toEqual({ url: "https://example.test/items", method: "GET" });
    expect(fs.existsSync(path.join(root, "emulators", "captures", "svc", "get-items.json"))).toBe(true);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
