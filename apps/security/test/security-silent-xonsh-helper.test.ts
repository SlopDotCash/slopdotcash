// Spec citation: xonsh (`xonsh <file>` runs the named .xsh script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.xsh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent xonsh", () => {
  it("acquires the script xonsh runs", () => {
    expect([...run("xonsh setup.xsh\n").included]).toEqual(["setup.xsh"]);
    expect([...run("xonsh -i setup.xsh\n").included]).toEqual(["setup.xsh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("xonsh missing.xsh\n").unacquired.length).toBe(1);
    expect(run("xonsh https://example.com/setup.xsh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("xonsh --version\n").unacquired).toEqual([]);
    expect(run("xonsh --help\n").unacquired).toEqual([]);
  });
});
