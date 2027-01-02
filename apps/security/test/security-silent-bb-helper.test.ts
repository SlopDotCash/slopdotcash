// Spec citation: bb (`bb <file>` runs the named Babashka (bb) script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.clj", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent bb", () => {
  it("acquires the script bb runs", () => {
    expect([...run("bb setup.clj\n").included]).toEqual(["setup.clj"]);
    expect([...run("bb -f setup.clj\n").included]).toEqual(["setup.clj"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("bb missing.clj\n").unacquired.length).toBe(1);
    expect(run("bb https://example.com/setup.clj\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("bb --version\n").unacquired).toEqual([]);
    expect(run("bb --help\n").unacquired).toEqual([]);
  });
});
