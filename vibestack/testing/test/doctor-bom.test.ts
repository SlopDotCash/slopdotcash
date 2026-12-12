import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkStack, otherPackageManager, stackProblems } from "../../doctor.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("doctor reads BOM-prefixed package.json files", () => {
  it("still flags a non-pnpm packageManager and stack-replacing dependencies", () => {
    const dir = makeTempDir("vs-doctor-bom-");
    fs.writeFileSync(
      path.join(dir, "package.json"),
      '\uFEFF{ "packageManager": "npm@10.0.0", "devDependencies": { "jest": "^29.0.0", "tailwindcss": "^3.0.0" } }',
      "utf8",
    );
    expect(otherPackageManager(dir)).toContain("npm@10.0.0");
    expect(stackProblems(dir)).toEqual([
      "package.json depends on jest: Vitest runs the tests",
      "package.json depends on tailwindcss ^3.0.0: the stack uses version 4",
    ]);
    expect(checkStack(dir).status).not.toBe("ok");
  });

  it("still reports a clean BOM-prefixed package.json as clean", () => {
    const dir = makeTempDir("vs-doctor-bom-clean-");
    fs.writeFileSync(
      path.join(dir, "package.json"),
      '\uFEFF{ "packageManager": "pnpm@10.0.0", "devDependencies": { "vitest": "^3.0.0" } }',
      "utf8",
    );
    expect(otherPackageManager(dir)).toBeUndefined();
    expect(stackProblems(dir)).toEqual([]);
    expect(checkStack(dir).status).toBe("ok");
  });
});
