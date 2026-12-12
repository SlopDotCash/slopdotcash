import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkStack, stackProblems } from "../../doctor.ts";

const tempDirs: string[] = [];

function scratch(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-doctor-stack-"));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("doctor reads every place pnpm pins a stack major", () => {
  it("flags an override that pins an older major, in block, selector, parent and flow forms", () => {
    const block = scratch({
      "pnpm-workspace.yaml": "packages:\n  - apps/*\noverrides:\n  tailwindcss: ^3.4.0\n",
      "package.json": '{"devDependencies":{"tailwindcss":"^4.0.0"}}\n',
      "apps/web/package.json": '{"dependencies":{"tailwindcss":"^4.0.0"}}\n',
    });
    expect(stackProblems(block)).toEqual(["pnpm-workspace.yaml overrides tailwindcss ^3.4.0: the stack uses version 4"]);
    expect(checkStack(block).status).not.toBe("ok");

    const selectors = scratch({
      "pnpm-workspace.yaml": 'overrides:\n  "alchemy@^2.0.0": 1.9.0\n  "@tailwindcss/vite>tailwindcss": ^3.4.0\n  "ws@>=8.0.0 <8.23.0": 8.23.0\n',
      "package.json": "{}\n",
    });
    expect(stackProblems(selectors)).toEqual([
      "pnpm-workspace.yaml overrides alchemy 1.9.0: the stack uses version 2",
      "pnpm-workspace.yaml overrides tailwindcss ^3.4.0: the stack uses version 4",
    ]);

    const flow = scratch({
      "pnpm-workspace.yaml": "overrides: { tailwindcss: ^3.4.0, unenv: 2.0.0 }\n",
      "package.json": "{}\n",
    });
    expect(stackProblems(flow)).toEqual(["pnpm-workspace.yaml overrides tailwindcss ^3.4.0: the stack uses version 4"]);

    const catalog = scratch({
      "pnpm-workspace.yaml": "catalog:\n  tailwindcss: ^3.4.0\noverrides:\n  tailwindcss: catalog:\n",
      "package.json": "{}\n",
    });
    expect(stackProblems(catalog)).toEqual(["pnpm-workspace.yaml overrides tailwindcss ^3.4.0: the stack uses version 4"]);

    const spaced = scratch({
      "pnpm-workspace.yaml": "overrides:\n  tailwindcss: 3.0.0 - 3.9.9\n  alchemy: ^1.0.0 || ^1.5.0\n",
      "package.json": "{}\n",
    });
    expect(stackProblems(spaced)).toEqual([
      "pnpm-workspace.yaml overrides tailwindcss 3.0.0 - 3.9.9: the stack uses version 4",
      "pnpm-workspace.yaml overrides alchemy ^1.0.0 || ^1.5.0: the stack uses version 2",
    ]);

    const spacedFlow = scratch({
      "pnpm-workspace.yaml": "overrides: { tailwindcss: 3.0.0 - 3.9.9, unenv: 2.0.0 }\n",
      "package.json": "{}\n",
    });
    expect(stackProblems(spacedFlow)).toEqual(["pnpm-workspace.yaml overrides tailwindcss 3.0.0 - 3.9.9: the stack uses version 4"]);

    const spacedCatalog = scratch({
      "pnpm-workspace.yaml": "catalog:\n  tailwindcss: 3.0.0 - 3.9.9\noverrides:\n  tailwindcss: catalog:\n",
      "package.json": "{}\n",
    });
    expect(stackProblems(spacedCatalog)).toEqual(["pnpm-workspace.yaml overrides tailwindcss 3.0.0 - 3.9.9: the stack uses version 4"]);
  });

  it("flags root pnpm.overrides and optionalDependencies", () => {
    const dir = scratch({
      "package.json": '{"pnpm":{"overrides":{"tailwindcss":"^3.4.0"}},"optionalDependencies":{"alchemy":"^1.0.0","jest":"^30.0.0"}}\n',
    });
    expect(stackProblems(dir)).toEqual([
      "package.json depends on jest: Vitest runs the tests",
      "package.json depends on alchemy ^1.0.0: the stack uses version 2",
      "package.json overrides tailwindcss ^3.4.0: the stack uses version 4",
    ]);
  });

  it("keeps current pins, removals, $ references, peer ranges and member pnpm fields clean", () => {
    const dir = scratch({
      "pnpm-workspace.yaml": "packages:\n  - apps/*\noverrides:\n  tailwindcss: ^4.1.0\n  alchemy: '-'\n",
      "package.json": '{"devDependencies":{"tailwindcss":"^4.0.0"},"peerDependencies":{"alchemy":"^1.0.0"},"pnpm":{"overrides":{"alchemy":"$alchemy"}}}\n',
      "apps/web/package.json": '{"pnpm":{"overrides":{"tailwindcss":"^3.4.0"}}}\n',
    });
    expect(stackProblems(dir)).toEqual([]);
    expect(checkStack(dir).status).toBe("ok");
  });
});
