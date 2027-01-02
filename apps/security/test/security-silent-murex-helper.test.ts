// Spec citation: murex (`murex <file>` runs the named Murex script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.mx", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent murex", () => {
  it("acquires the script murex runs", () => {
    expect([...run("murex setup.mx\n").included]).toEqual(["setup.mx"]);
    expect([...run("murex -l setup.mx\n").included]).toEqual(["setup.mx"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("murex missing.mx\n").unacquired.length).toBe(1);
    expect(run("murex https://example.com/setup.mx\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("murex --version\n").unacquired).toEqual([]);
    expect(run("murex --help\n").unacquired).toEqual([]);
  });
});
