// Spec citation: Hy (`hy <file>` runs the named Hy script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.hy", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent hy", () => {
  it("acquires the script hy runs", () => {
    expect([...run("hy setup.hy\n").included]).toEqual(["setup.hy"]);
    expect([...run("hy --spy setup.hy\n").included]).toEqual(["setup.hy"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("hy missing.hy\n").unacquired.length).toBe(1);
    expect(run("hy https://example.com/setup.hy\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("hy --version\n").unacquired).toEqual([]);
    expect(run("hy --help\n").unacquired).toEqual([]);
  });
});
