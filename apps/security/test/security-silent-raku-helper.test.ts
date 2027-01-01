// Spec citation: Raku (`raku <file>` runs the named Raku script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.raku", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent raku", () => {
  it("acquires the script raku runs", () => {
    expect([...run("raku setup.raku\n").included]).toEqual(["setup.raku"]);
    expect([...run("raku -I lib setup.raku\n").included]).toEqual(["setup.raku"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("raku missing.raku\n").unacquired.length).toBe(1);
    expect(run("raku https://example.com/setup.raku\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("raku --version\n").unacquired).toEqual([]);
    expect(run("raku --help\n").unacquired).toEqual([]);
  });
});
