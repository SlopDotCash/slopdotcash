// Spec citation: Coq/Rocq `coqtop -l FILE` (alias `-load-vernac-source FILE`, and `-init-file FILE` at startup) loads and executes the named vernacular file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.v", text: "Definition x := 1.\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent coqtop", () => {
  it("acquires the script coqtop loads", () => {
    expect([...run("coqtop -l setup.v\n").included]).toEqual(["setup.v"]);
    expect([...run("coqtop -load-vernac-source setup.v\n").included]).toEqual(["setup.v"]);
    expect([...run("coqtop -batch -l setup.v\n").included]).toEqual(["setup.v"]);
    expect([...run("coqtop -R . Top -l setup.v\n").included]).toEqual(["setup.v"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("coqtop -l missing.v\n").unacquired.length).toBe(1);
    expect(run("coqtop -l https://example.com/setup.v\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("coqtop -v\n").unacquired).toEqual([]);
    expect(run("coqtop --help\n").unacquired).toEqual([]);
    expect(run("coqtop -where\n").unacquired).toEqual([]);
  });
});
