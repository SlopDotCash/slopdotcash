// Spec citation: Fennel (`fennel <file>` runs the named Fennel script, and `-l`/`--load <file>` and `--compile <file>` load the named file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.fnl", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent fennel", () => {
  it("acquires the script fennel runs", () => {
    expect([...run("fennel setup.fnl\n").included]).toEqual(["setup.fnl"]);
    expect([...run("fennel --load setup.fnl\n").included]).toEqual(["setup.fnl"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("fennel missing.fnl\n").unacquired.length).toBe(1);
    expect(run("fennel https://example.com/setup.fnl\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("fennel --version\n").unacquired).toEqual([]);
    expect(run("fennel --help\n").unacquired).toEqual([]);
  });
});
