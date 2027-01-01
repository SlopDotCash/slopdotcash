import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("rush projects discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Rush projects from projectFolder entries in a commented rush.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), "{\n  // Rush allows comments in rush.json\n  \"projects\": [\n    { \"packageName\": \"one\", \"projectFolder\": \"libs/one\" },\n    { \"packageName\": \"two\", \"projectFolder\": \"libs/two\" }\n  ]\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a Rush project at the repo root declared with projectFolder '.'", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-root-"));
    const root = path.join(base, "repo");
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(base, "src"), { recursive: true });
      fs.writeFileSync(path.join(base, "src", "outside.ts"), "export const outside = 1;\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n');
      // Isolated: "." alone (no "./" sibling to mask it) must reach the root src
      // even though the Foundry redirect excludes the plain root-src fallback.
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root", projectFolder: "." },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root", projectFolder: "." },
        { packageName: "root-again", projectFolder: "./" },
        { packageName: "escape", projectFolder: ".." },
        { packageName: "absolute", projectFolder: "/elsewhere" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "foundry.toml"));
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root", projectFolder: "." },
        { packageName: "root-again", projectFolder: "./" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("yields no Rush dirs when a block comment is unterminated, however valid the projects before it (root src only)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-recover-"));
    try {
      for (const dir of ["src", "libs/one/src", "libs/two/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), '/* don\'t " */\n{"projects":[{"projectFolder":"libs\\\\one"},{"projectFolder":"libs/one/"},{"projectFolder":"."},{"projectFolder":"libs/two"}]} /* never closed\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a balanced rush.json with JSONC trailing commas", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-trailing-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), '{ "projects": [ { "projectFolder": "libs/one", }, { "projectFolder": "libs/two", }, ], }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "rush.json"), '{ "projects": [ {,}, { "projectFolder": "libs/one" }, ], }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses symlinked project folders and src directories escaping the root", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-contained-"));
    const root = path.join(base, "root");
    try {
      fs.mkdirSync(path.join(root, "libs", "real", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "src", "index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(base, "outside", "src"), { recursive: true });
      fs.writeFileSync(path.join(base, "outside", "src", "index.ts"), "export const outside = 1;\n");
      fs.symlinkSync(path.join(base, "outside"), path.join(root, "libs", "link"), "dir");
      fs.mkdirSync(path.join(root, "libs", "src-link"), { recursive: true });
      fs.symlinkSync(path.join(base, "outside", "src"), path.join(root, "libs", "src-link", "src"), "dir");
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "real", projectFolder: "libs/real" },
        { packageName: "link", projectFolder: "libs/link" },
        { packageName: "src-link", projectFolder: "libs/src-link" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("skips a symlink-loop project folder and yields nothing from a colon unterminated comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-loop-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(root, "libs"), { recursive: true });
      fs.symlinkSync(path.join(root, "libs", "loop"), path.join(root, "libs", "loop"), "dir");
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { projectFolder: "libs/loop" },
        { projectFolder: "libs/one" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "rush.json"), '{"projects":[{"projectFolder":"libs/one"},{"projectFolder": /* unterminated');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads rush.json saved with a UTF-8 BOM and yields nothing from a truncated one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-bom-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "rush.json"), "\uFEFF// rush\n" + JSON.stringify({ projects: [{ projectFolder: "libs/one" }] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "rush.json"), '\uFEFF{"projects":[{"projectFolder":"libs/one"},');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "rush.json"), "\uFEFF{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a rush.json symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      const manifest = '{"projects":[{"projectFolder":"libs/one"}]}';
      fs.writeFileSync(path.join(outside, "rush.json"), manifest);
      fs.mkdirSync(path.dirname(path.join(root, "rush.json")), { recursive: true });
      fs.symlinkSync(path.join(outside, "rush.json"), path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "rush.json"));
      fs.writeFileSync(path.join(root, "rush-manifest.json"), manifest);
      fs.symlinkSync(path.join(root, "rush-manifest.json"), path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("scans a Rush project once when an in-root symlink alias declares it again", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-alias-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.symlinkSync(path.join(root, "libs", "one"), path.join(root, "libs", "alias"), "dir");
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "one", projectFolder: "libs/one" },
        { packageName: "alias", projectFolder: "libs/alias" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("counts a physical source file once across Rush and fallback discovery", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-cross-discovery-"));
    try {
      fs.mkdirSync(path.join(root, "packages/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages/one/src/index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(root, "libs"), { recursive: true });
      fs.symlinkSync("../packages/one", path.join(root, "libs/one"), "dir");
      fs.writeFileSync(path.join(root, "rush.json"), '{"projects":[{"projectFolder":"libs/one"}]}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("yields no Rush dirs from a truncated rush.json Rush itself would reject", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-truncated-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/src/index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "rush.json"),
        '{"projects":[{"projectFolder":"libs/one"},{"projectFolder":');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "rush.json"),
        '{"projects":[{"projectFolder":"libs/one"},]}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans a Rush project declared first under an ignored dir and again via an in-root symlink alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-ignored-alias-"));
    try {
      fs.mkdirSync(path.join(root, "vendor/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "vendor/one/src/index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(root, "libs"), { recursive: true });
      fs.symlinkSync(path.join(root, "vendor/one"), path.join(root, "libs/one"), "dir");
      fs.writeFileSync(path.join(root, "rush.json"),
        '{ "projects": [ { "packageName": "one", "projectFolder": "vendor/one" }, { "packageName": "one-alias", "projectFolder": "libs/one" } ] }\n');
      expect(auditExternalServices(root, { ignoreDirs: ["vendor"] }).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("skips an oversized rush.json instead of reading it whole", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/src/index.ts"), "export const value = 1;\n");
      const pad = "x".repeat(1048576);
      fs.writeFileSync(path.join(root, "rush.json"),
        '{ "pad": "' + pad + '", "projects": [ { "packageName": "one", "projectFolder": "libs/one" } ] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "rush.json"),
        '{ "projects": [ { "packageName": "one", "projectFolder": "libs/one" } ] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a Rush project after a CR-terminated line comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-cr-comment-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/src/index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "rush.json"),
        '// Rush manifest\r{"projects":[{"packageName":"one","projectFolder":"libs/one"}]}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not let ./ segments or doubled slashes in projectFolder bypass ignoreDirs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-dotdot-ignore-"));
    try {
      for (const dir of ["vendor/one", "libs/one"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export const value = 1;\n");
      }
      for (const folder of ["./././vendor/one", ".//vendor/one", "vendor/./one", "vendor//one", "vendor/././one"]) {
        fs.writeFileSync(path.join(root, "rush.json"),
          JSON.stringify({ projects: [{ packageName: "one", projectFolder: folder }] }));
        expect(auditExternalServices(root, { ignoreDirs: ["vendor"] }).scannedFiles).toBe(0);
      }
      fs.writeFileSync(path.join(root, "rush.json"),
        JSON.stringify({ projects: [{ packageName: "one", projectFolder: "libs/./one" }] }));
      expect(auditExternalServices(root, { ignoreDirs: ["vendor"] }).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps standalone Python scripts outside a shared source directory out of discovery", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-shared-src-"));
    try {
      fs.mkdirSync(path.join(root, "services/first/src"), { recursive: true });
      fs.mkdirSync(path.join(root, "services/second"), { recursive: true });
      fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({
        spec: { owners: {
          first: { dir: "services/first", lang: "python" },
          second: { dir: "services/second", lang: "python" },
        } },
      }));
      fs.writeFileSync(path.join(root, "services/first/src/client.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "services/second/tool.py"), "import httpx\n");
      fs.symlinkSync("../first/src", path.join(root, "services/second/src"), "dir");
      expect(auditExternalServices(root).httpClients.map(({ file }) => file)).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans the same files whichever order aliased Rush projects are declared in", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-alias-order-"));
    try {
      fs.mkdirSync(path.join(root, "shared", "generated"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "direct.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "shared", "generated", "status.ts"), "import Stripe from 'stripe';\n");
      for (const pkg of ["a", "b"]) {
        fs.mkdirSync(path.join(root, "units", pkg), { recursive: true });
        fs.symlinkSync(path.join(root, "shared"), path.join(root, "units", pkg, "src"), "dir");
      }
      const rush = (order: string[]) => JSON.stringify({ projects: order.map((pkg) => ({ packageName: pkg, projectFolder: `units/${pkg}` })) });
      fs.writeFileSync(path.join(root, "rush.json"), rush(["a", "b"]));
      expect(auditExternalServices(root, { ignoreDirs: ["units/a/src/generated"] }).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "rush.json"), rush(["b", "a"]));
      expect(auditExternalServices(root, { ignoreDirs: ["units/a/src/generated"] }).scannedFiles).toBe(2);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("reports the same service location for reordered equivalent scan roots", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-root-order-"));
    try {
      fs.mkdirSync(path.join(root, "project/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "project/src/client.ts"), "import Stripe from 'stripe';\n");
      fs.symlinkSync("project", path.join(root, "alias"), "dir");
      const locations = (scanDirs?: string[]) =>
        auditExternalServices(root, { scanDirs }).services
          .filter(({ service }) => service === "stripe")
          .flatMap(({ references }) => references.map(({ file }) => file));
      expect(locations(["project/src", "alias/src"])).toEqual(["alias/src/client.ts"]);
      expect(locations(["alias/src", "project/src"])).toEqual(["alias/src/client.ts"]);
      const rush = (folders: string[]) => {
        fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({
          projects: folders.map((projectFolder) => ({ projectFolder })),
        }));
        return locations();
      };
      expect(rush(["project", "alias"])).toEqual(["alias/src/client.ts"]);
      expect(rush(["alias", "project"])).toEqual(["alias/src/client.ts"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("normalises trailing and doubled slashes in projectFolder and skips an entry without one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-slashes-"));
    try {
      for (const pkg of ["web", "api"]) {
        fs.mkdirSync(path.join(root, "apps", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "apps", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "web", projectFolder: "apps/web/" },
        { packageName: "web-again", projectFolder: "apps//web" },
        { packageName: "api", projectFolder: "apps//api" },
        { packageName: "missing" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses a backslash-rooted or UNC projectFolder like a slash-rooted one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-backslash-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root-relative", projectFolder: "\\libs\\one" },
        { packageName: "unc", projectFolder: "\\\\server\\share" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "one", projectFolder: "libs/one" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("resolves projectFolder segments lexically: root spellings and internal .. that stay inside", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-lexical-"));
    try {
      for (const dir of ["src", "libs/one/src", "vendor/one/src", "units/api/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export const value = 1;\n");
      }
      // Foundry redirect excludes the plain root-src fallback, so the root
      // src is reached only through a Rush root project.
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n');
      const scan = (folder: string, ignoreDirs?: string[]) => {
        fs.writeFileSync(path.join(root, "rush.json"),
          JSON.stringify({ projects: [{ packageName: "one", projectFolder: folder }] }));
        return auditExternalServices(root, ignoreDirs ? { ignoreDirs } : undefined).scannedFiles;
      };
      for (const folder of ["././", "./.", ".//.", "libs/.."]) {
        expect(scan(folder)).toBe(1);
      }
      expect(scan("vendor/../libs/one")).toBe(1);
      expect(scan("libs/../libs/one")).toBe(1);
      expect(scan("units/web/../api")).toBe(1);
      expect(scan("libs/../vendor/one", ["vendor"])).toBe(0);
      expect(scan("../one")).toBe(0);
      expect(scan("libs/../../one")).toBe(0);
      expect(scan("..")).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

});
