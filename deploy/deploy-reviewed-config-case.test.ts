// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadReviewedConfigs } from "./catalog.ts";

const citation = 'spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"';

describe("loadReviewedConfigs", () => {
  it(`reads a reviewed config named in another letter case (${citation})`, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-reviewed-"));
    const dir = path.join(root, "apps", "fee", "wrangler");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "fee.Staging.JSONC"), JSON.stringify({ name: "fee", vars: { SLOP_ENVIRONMENT: "Staging" } }));
    fs.writeFileSync(path.join(dir, "fee.template.jsonc"), JSON.stringify({ name: "fee" }));
    const configs = loadReviewedConfigs(root);
    expect(configs.map((config) => [config.environment, config.template])).toEqual([["Staging", false], [undefined, true]]);
  });

  it(`refuses reviewed configs whose names differ only by letter case (${citation})`, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-reviewed-"));
    const dir = path.join(root, "apps", "fee", "wrangler");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "fee.staging.jsonc"), JSON.stringify({ name: "fee", vars: { SLOP_ENVIRONMENT: "staging" } }));
    fs.writeFileSync(path.join(dir, "fee.Staging.JSONC"), JSON.stringify({ name: "fee", vars: { SLOP_ENVIRONMENT: "Staging" } }));
    expect(() => loadReviewedConfigs(root)).toThrow(/differ only by letter case/u);
  });
});
