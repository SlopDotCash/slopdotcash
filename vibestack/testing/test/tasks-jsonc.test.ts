import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveRemoteCacheConfig } from "../../commands.ts";
import { stripJsonc } from "../../tasks.ts";

describe("stripJsonc", () => {
  it("removes trailing commas without touching commas inside strings", () => {
    expect(JSON.parse(stripJsonc('{"a":"x,]","b":1,}'))).toEqual({ a: "x,]", b: 1 });
    expect(JSON.parse(stripJsonc('{"a":"x,}","b":1,} // c'))).toEqual({ a: "x,}", b: 1 });
    expect(JSON.parse(stripJsonc('{"tasks":{"build":{"env":["A,]"]}},}'))).toEqual({ tasks: { build: { env: ["A,]"] } } });
  });

  it("reads a BOM-prefixed turbo.jsonc like a plain one", () => {
    expect(JSON.parse(stripJsonc("\uFEFF{\"tasks\":{\"build\":{}},} // c"))).toEqual({ tasks: { build: {} } });
  });
});

describe("resolveRemoteCacheConfig", () => {
  it("reads remoteCache.apiUrl from a BOM-prefixed turbo.json", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-bom-"));
    const saved = process.env.TURBO_API;
    delete process.env.TURBO_API;
    try {
      fs.writeFileSync(path.join(root, "turbo.json"), "\uFEFF" + JSON.stringify({ remoteCache: { apiUrl: "https://cache.example" } }));
      await expect(resolveRemoteCacheConfig(root, [])).resolves.toMatchObject({ apiUrl: "https://cache.example" });
    } finally {
      if (saved === undefined) delete process.env.TURBO_API; else process.env.TURBO_API = saved;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
