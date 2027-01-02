// Spec citation: tcsh (`tcsh <file>` runs the named tcsh script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.csh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent tcsh", () => {
  it("acquires the script tcsh runs", () => {
    expect([...run("tcsh setup.csh\n").included]).toEqual(["setup.csh"]);
    expect([...run("tcsh -x setup.csh\n").included]).toEqual(["setup.csh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("tcsh missing.csh\n").unacquired.length).toBe(1);
    expect(run("tcsh https://example.com/setup.csh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("tcsh --version\n").unacquired).toEqual([]);
    expect(run("tcsh --help\n").unacquired).toEqual([]);
  });
});
