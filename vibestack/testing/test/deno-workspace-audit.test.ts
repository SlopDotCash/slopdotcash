import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices, readDenoWorkspaceDirs } from "../../emulate/registry.ts";

function withTempDir<T>(prefix: string, run: (dir: string) => T): T {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  try {
    return run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeMember(root: string, rel: string, modBody: string): void {
  fs.mkdirSync(path.join(root, rel), { recursive: true });
  fs.writeFileSync(path.join(root, rel, "mod.ts"), modBody);
  fs.writeFileSync(
    path.join(root, rel, "deno.json"),
    JSON.stringify({ name: `@scope/${rel.split("/").pop()}`, exports: "./mod.ts" }),
  );
}

const STRIPE_MOD = `const res = await fetch("https://api.stripe.com/v1/charges");\nexport { res };\n`;

describe("deno workspace discovery", () => {
  it("discovers a Deno workspace member whose mod.ts sits at the member root", () => {
    withTempDir("slop-deno-audit-", (root) => {
      writeMember(root, "packages/api", STRIPE_MOD);
      fs.writeFileSync(
        path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/*"] }),
      );
      expect(readDenoWorkspaceDirs(root)).toEqual(["packages/api"]);
      const audit = auditExternalServices(root);
      expect(audit.scannedFiles).toBe(1);
      const stripe = audit.uncovered.find((s) => s.service === "stripe");
      expect(stripe).toBeDefined();
      expect(stripe!.references.some((ref) => ref.file === "packages/api/mod.ts")).toBe(true);
    });
  });

  it("reads deno.jsonc workspaces with comments and trailing commas", () => {
    withTempDir("slop-deno-jsonc-", (root) => {
      writeMember(root, "packages/api", STRIPE_MOD);
      writeMember(root, "packages/web", "export {};\n");
      fs.writeFileSync(
        path.join(root, "deno.jsonc"),
        `{\n  // workspace members\n  "workspace": ["./packages/api", "./packages/web",],\n}\n`,
      );
      expect(readDenoWorkspaceDirs(root)).toEqual(["packages/api", "packages/web"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    });
  });

  it("skips expanded dirs without their own deno.json and returns undefined with no workspace", () => {
    withTempDir("slop-deno-skip-", (root) => {
      fs.mkdirSync(path.join(root, "packages/plain"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages/plain", "mod.ts"), "export {};\n");
      writeMember(root, "packages/api", STRIPE_MOD);
      fs.writeFileSync(
        path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/*"] }),
      );
      expect(readDenoWorkspaceDirs(root)).toEqual(["packages/api"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ name: "root" }));
      expect(readDenoWorkspaceDirs(root)).toBeUndefined();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    });
  });
});
