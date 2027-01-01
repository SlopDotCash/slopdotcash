// Spec citation: JShell (`jshell <file>` loads and executes the named .jsh load file on startup, and `--startup <file>` executes the named startup file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.jsh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent jshell", () => {
  it("acquires the script jshell runs", () => {
    expect([...run("jshell setup.jsh\n").included]).toEqual(["setup.jsh"]);
    expect([...run("jshell --startup setup.jsh\n").included]).toEqual(["setup.jsh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("jshell missing.jsh\n").unacquired.length).toBe(1);
    expect(run("jshell https://example.com/setup.jsh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("jshell --version\n").unacquired).toEqual([]);
    expect(run("jshell --help\n").unacquired).toEqual([]);
  });
});
