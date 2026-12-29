import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readJsonObject, stripJsonc } from "../../tasks.ts";

describe("stripJsonc", () => {
  it("removes trailing commas without touching commas inside strings", () => {
    expect(JSON.parse(stripJsonc('{"a":"x,]","b":1,}'))).toEqual({ a: "x,]", b: 1 });
    expect(JSON.parse(stripJsonc('{"a":"x,}","b":1,} // c'))).toEqual({ a: "x,}", b: 1 });
    expect(JSON.parse(stripJsonc('{"tasks":{"build":{"env":["A,]"]}},}'))).toEqual({ tasks: { build: { env: ["A,]"] } } });
  });

  it("reads comments and trailing commas in turbo.json, not only turbo.jsonc", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-turbo-jsonc-"));
    try {
      const file = path.join(dir, "turbo.json");
      fs.writeFileSync(file, '{\n  // pinned remote cache\n  "remoteCache": { "apiUrl": "https://cache.example.com" },\n  "tasks": { "build": {} },\n}\n');
      expect(readJsonObject(file)).toEqual({ remoteCache: { apiUrl: "https://cache.example.com" }, tasks: { build: {} } });
      fs.writeFileSync(file, "{oops");
      expect(readJsonObject(file)).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
