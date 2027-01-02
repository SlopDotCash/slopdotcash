// Spec citation: rc (`rc <file>` runs the named rc shell script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.rc", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent rc", () => {
  it("acquires the script rc runs", () => {
    expect([...run("rc setup.rc\n").included]).toEqual(["setup.rc"]);
    expect([...run("rc -x setup.rc\n").included]).toEqual(["setup.rc"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("rc missing.rc\n").unacquired.length).toBe(1);
    expect(run("rc https://example.com/setup.rc\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("rc --version\n").unacquired).toEqual([]);
    expect(run("rc --help\n").unacquired).toEqual([]);
  });
});
