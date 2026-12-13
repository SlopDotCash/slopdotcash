import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { checkStack } from "../../doctor.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-stack-ranges-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

it.each([
  ["^3.0.0 >=3.1.0", "fail"],
  [">=3.1.0 ^3.0.0", "fail"],
  ["~ 3.1.0 >= 3.1.1", "fail"],
  ["^3.0.0 <5", "fail"],
  [">=3 <5 <4", "fail"],
  ["<4 >=3 <5", "fail"],
  ["^3.0.0", "fail"],
  [">=3.4 <4", "fail"],
  ["^4.0.0 >=4.1.0", "ok"],
  ["^3.0.0 >=3.1.0 || ^4", "ok"],
  [">=3.1.0", "ok"],
  ["3.0.0 - 4.1.0", "ok"],
])("reports %s as %s in the stack check", (range, status) => {
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ devDependencies: { tailwindcss: range } }));
  expect(checkStack(root).status).toBe(status);
});
