// Spec citation: Bigloo (`bigloo -i <file>` interprets the module instead of compiling it, and `-load <file>` loads a file before compiling) executes the named Scheme file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.scm", text: "(display \"hi\")\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent bigloo", () => {
  it("acquires the script bigloo loads", () => {
    expect([...run("bigloo -i setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("bigloo -q -load setup.scm -i setup.scm\n").included]).toEqual(["setup.scm"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("bigloo -i missing.scm\n").unacquired.length).toBe(1);
    expect(run("bigloo -load https://example.com/setup.scm -i setup.scm\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("bigloo -version\n").unacquired).toEqual([]);
    expect(run("bigloo -help\n").unacquired).toEqual([]);
  });
});
