import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadPagesRoutes, loadReviewedConfigs } from "./catalog.ts";

function root(files: Readonly<Record<string, string>>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deploy-duplicate-key-"));
  for (const [relative, text] of Object.entries(files)) {
    const file = path.join(dir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return dir;
}

const config = (text: string) => root({ "apps/x/wrangler/x.staging.jsonc": text });

describe("reviewed config JSON keys", () => {
  it("refuses a wrangler config that names one key twice", () => {
    expect(loadReviewedConfigs(config('{ "name": "x-staging", "vars": { "SLOP_ENVIRONMENT": "staging" } }'))[0]?.environment).toBe("Staging");
    expect(() =>
      loadReviewedConfigs(config('{"name":"x-production","name":"x-staging","vars":{"SLOP_ENVIRONMENT":"staging"}}')),
    ).toThrow('JSON text names the key "name" twice');
    expect(() =>
      loadReviewedConfigs(config('{"name":"x-staging","vars":{"SLOP_ENVIRONMENT":"production","SLOP_ENVIRONMENT":"staging"}}')),
    ).toThrow('JSON text names the key "SLOP_ENVIRONMENT" twice');
    expect(() =>
      loadReviewedConfigs(config('{"name":"x-staging","vars":{"SLOP_ENVIRONMENT":"staging"},"\\u006eame":"other"}')),
    ).toThrow('JSON text names the key "name" twice');
  });

  it("does not read a key spelling inside a string value as a duplicate, and refuses a repeated routes key", () => {
    expect(
      loadReviewedConfigs(
        config('{"name":"x-staging","vars":{"SLOP_ENVIRONMENT":"staging","NOTE":"\\"name\\":\\"fake\\""}}'),
      )[0]?.file.name,
    ).toBe("x-staging");
    expect(() =>
      loadPagesRoutes(root({ "apps/app/public/_routes.json": '{"version":1,"include":["/api/*"],"include":["/other/*"],"exclude":[]}' })),
    ).toThrow('JSON text names the key "include" twice');
    expect(loadPagesRoutes(root({ "apps/app/public/_routes.json": '{"version":1,"include":["/api/*"],"exclude":[]}' }))).toEqual(["/api/*"]);
  });
});
