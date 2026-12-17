import { expect, it } from "vitest";
import { isInstall } from "../prepare.ts";

it("recognises bun and flagged install commands", () => {
  expect(isInstall(["bun", "install"])).toBe(true);
  expect(isInstall(["pnpm", "--dir", "tools", "install"])).toBe(true);
  expect(isInstall(["npm", "--prefix", "tools", "install"])).toBe(true);
  expect(isInstall(["yarn", "--cwd", "tools"])).toBe(true);
  expect(isInstall(["npm", "--prefix=tools", "add", "left-pad"])).toBe(true);
});

it("does not call other commands installs", () => {
  expect(isInstall(["bun", "run", "build"])).toBe(false);
  expect(isInstall(["npm", "--prefix", "tools", "run", "build"])).toBe(false);
  expect(isInstall(["pnpm", "--dir", "tools", "run", "build"])).toBe(false);
});
