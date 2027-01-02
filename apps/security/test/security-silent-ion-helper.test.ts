// Spec citation: ion (`ion <file>` runs the named Ion shell script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.ion", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent ion", () => {
  it("acquires the script ion runs", () => {
    expect([...run("ion setup.ion\n").included]).toEqual(["setup.ion"]);
    expect([...run("ion -x setup.ion\n").included]).toEqual(["setup.ion"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("ion missing.ion\n").unacquired.length).toBe(1);
    expect(run("ion https://example.com/setup.ion\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("ion --version\n").unacquired).toEqual([]);
    expect(run("ion --help\n").unacquired).toEqual([]);
  });
});
