// Spec citation: Io (`io <file>`) reads and executes the named Io file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.io", text: "\"hi\" println\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent io", () => {
  it("acquires the script io loads", () => {
    expect([...run("io setup.io\n").included]).toEqual(["setup.io"]);
    expect([...run("io -i setup.io\n").included]).toEqual(["setup.io"]);
    expect([...run("io -- setup.io\n").included]).toEqual(["setup.io"]);
    expect([...run("io setup.io arg1\n").included]).toEqual(["setup.io"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("io missing.io\n").unacquired.length).toBe(1);
    expect(run("io https://example.com/setup.io\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("io -v\n").unacquired).toEqual([]);
    expect(run("io --help\n").unacquired).toEqual([]);
  });
});
