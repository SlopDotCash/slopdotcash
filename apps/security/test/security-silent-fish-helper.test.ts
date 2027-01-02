// Spec citation: fish (`fish <file>` runs the named .fish script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.fish", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent fish", () => {
  it("acquires the script fish runs", () => {
    expect([...run("fish setup.fish\n").included]).toEqual(["setup.fish"]);
    expect([...run("fish -l setup.fish\n").included]).toEqual(["setup.fish"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("fish missing.fish\n").unacquired.length).toBe(1);
    expect(run("fish https://example.com/setup.fish\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("fish --version\n").unacquired).toEqual([]);
    expect(run("fish --help\n").unacquired).toEqual([]);
  });
});
