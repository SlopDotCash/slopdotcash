// Spec citation: mksh (`mksh <file>` runs the named mksh script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.sh", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent mksh", () => {
  it("acquires the script mksh runs", () => {
    expect([...run("mksh setup.sh\n").included]).toEqual(["setup.sh"]);
    expect([...run("mksh -x setup.sh\n").included]).toEqual(["setup.sh"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("mksh missing.sh\n").unacquired.length).toBe(1);
    expect(run("mksh https://example.com/setup.sh\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("mksh --version\n").unacquired).toEqual([]);
    expect(run("mksh --help\n").unacquired).toEqual([]);
  });
});
