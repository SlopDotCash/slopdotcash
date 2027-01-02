// Spec citation: elvish (`elvish <file>` runs the named .elv script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.elv", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent elvish", () => {
  it("acquires the script elvish runs", () => {
    expect([...run("elvish setup.elv\n").included]).toEqual(["setup.elv"]);
    expect([...run("elvish -norc setup.elv\n").included]).toEqual(["setup.elv"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("elvish missing.elv\n").unacquired.length).toBe(1);
    expect(run("elvish https://example.com/setup.elv\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("elvish --version\n").unacquired).toEqual([]);
    expect(run("elvish --help\n").unacquired).toEqual([]);
  });
});
