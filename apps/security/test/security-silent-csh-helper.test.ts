// Spec citation: csh (`csh <file>` runs the named C shell script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.csh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent csh", () => {
  it("acquires the script csh runs", () => {
    expect([...run("csh setup.csh\n").included]).toEqual(["setup.csh"]);
    expect([...run("csh -x setup.csh\n").included]).toEqual(["setup.csh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("csh missing.csh\n").unacquired.length).toBe(1);
    expect(run("csh https://example.com/setup.csh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("csh --version\n").unacquired).toEqual([]);
    expect(run("csh --help\n").unacquired).toEqual([]);
  });
});
