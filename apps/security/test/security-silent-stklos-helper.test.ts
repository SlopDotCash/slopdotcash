// Spec citation: stklos (`stklos <file>` runs the named STklos Scheme script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.scm", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent stklos", () => {
  it("acquires the script stklos runs", () => {
    expect([...run("stklos setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("stklos -q setup.scm\n").included]).toEqual(["setup.scm"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("stklos missing.scm\n").unacquired.length).toBe(1);
    expect(run("stklos https://example.com/setup.scm\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("stklos --version\n").unacquired).toEqual([]);
    expect(run("stklos --help\n").unacquired).toEqual([]);
  });
});
