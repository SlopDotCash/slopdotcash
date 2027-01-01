// Spec citation: npx/bunx (and the dlx equivalents pnpm dlx, bun x, npm exec) download a package that is not part of the reviewed source and execute its binary, so an install script using one runs code that was never acquired into install review; the scan must flag it unacquired instead of silently skipping it (yarn dlx already flags).
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [{ path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" }];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers package-exec runners", () => {
  it("flags npx, bunx, pnpm dlx, bun x and npm exec as unacquired", () => {
    for (const cmd of ["npx evil-pkg\n", "bunx evil-pkg\n", "pnpm dlx evil-pkg\n", "bun x evil-pkg\n", "npm exec evil-pkg\n"])
      expect(run(cmd).unacquired.length).toBe(1);
  });
  it("still admits version probes and manifest scripts", () => {
    expect(run("npx --version\n").unacquired).toEqual([]);
    expect(run("bunx --help\n").unacquired).toEqual([]);
    expect(run("npm run build\n").unacquired).toEqual([]);
  });
});
