// Spec citation: yash (`yash <file>` runs the named yash script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.sh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent yash", () => {
  it("acquires the script yash runs", () => {
    expect([...run("yash setup.sh\n").included]).toEqual(["setup.sh"]);
    expect([...run("yash -x setup.sh\n").included]).toEqual(["setup.sh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("yash missing.sh\n").unacquired.length).toBe(1);
    expect(run("yash https://example.com/setup.sh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("yash --version\n").unacquired).toEqual([]);
    expect(run("yash --help\n").unacquired).toEqual([]);
  });
});
