// Spec citation: sash (`sash <file>` runs the named Sagittarius Scheme (sash) script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.scm", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent sash", () => {
  it("acquires the script sash runs", () => {
    expect([...run("sash setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("sash -l setup.scm\n").included]).toEqual(["setup.scm"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("sash missing.scm\n").unacquired.length).toBe(1);
    expect(run("sash https://example.com/setup.scm\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("sash --version\n").unacquired).toEqual([]);
    expect(run("sash --help\n").unacquired).toEqual([]);
  });
});
