import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

const roots: string[] = [];

function makeProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-deno-workspace-"));
  roots.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const filePath = path.join(dir, rel);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("auditExternalServices on Deno workspaces", () => {
  it("discovers glob members carrying their own deno.json, including root mod.ts", () => {
    const root = makeProject({
      "deno.json": JSON.stringify({ workspace: ["./packages/*"] }),
      "packages/api/deno.json": JSON.stringify({ name: "@scope/api", exports: "./mod.ts" }),
      "packages/api/mod.ts": 'export const key = Deno.env.get("STRIPE_API_KEY");\n',
      // Matches the glob but has no deno.json(c): not a Deno member.
      "packages/plain/mod.ts": 'export const key = Deno.env.get("TWILIO_API_KEY");\n',
    });

    const audit = auditExternalServices(root);

    expect(audit.uncovered.map((s) => s.service)).toEqual(["stripe"]);
    expect(audit.uncovered[0]?.references.map((r) => r.file)).toEqual(["packages/api/mod.ts"]);
  });

  it("parses deno.jsonc comments and trailing commas, and honours negated members", () => {
    const root = makeProject({
      "deno.jsonc": [
        "{",
        "  // workspace members",
        '  "workspace": ["./libs/*", "!./libs/skip",],',
        "}",
      ].join("\n"),
      "libs/mail/deno.jsonc": '{ "name": "@scope/mail", }',
      "libs/mail/src/main.ts": 'export const key = Deno.env.get("RESEND_API_KEY");\n',
      "libs/skip/deno.json": JSON.stringify({ name: "@scope/skip" }),
      "libs/skip/mod.ts": 'export const key = Deno.env.get("SENDGRID_API_KEY");\n',
    });

    const audit = auditExternalServices(root);

    expect(audit.uncovered.map((s) => s.service)).toEqual(["resend"]);
    expect(audit.uncovered[0]?.references.map((r) => r.file)).toEqual(["libs/mail/src/main.ts"]);
  });

  it("ignores a malformed or non-array workspace declaration", () => {
    const root = makeProject({
      "deno.json": '{ "workspace": "./packages/*" }',
      "packages/api/deno.json": JSON.stringify({ name: "@scope/api" }),
      "packages/api/mod.ts": 'export const key = Deno.env.get("STRIPE_API_KEY");\n',
    });

    const audit = auditExternalServices(root);

    // The packages/<name>/src fallback does not reach a root-level mod.ts.
    expect(audit.uncovered).toEqual([]);
  });
});
