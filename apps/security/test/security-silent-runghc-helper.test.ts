// Spec citation: runghc (`runghc <file>` runs the named Haskell (runghc) script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.hs", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent runghc", () => {
  it("acquires the script runghc runs", () => {
    expect([...run("runghc setup.hs\n").included]).toEqual(["setup.hs"]);
    expect([...run("runghc -ilib setup.hs\n").included]).toEqual(["setup.hs"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("runghc missing.hs\n").unacquired.length).toBe(1);
    expect(run("runghc https://example.com/setup.hs\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("runghc --version\n").unacquired).toEqual([]);
    expect(run("runghc --help\n").unacquired).toEqual([]);
  });
});
