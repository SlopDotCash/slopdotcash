// Spec citation: ocaml (`ocaml <file>` runs the named OCaml script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.ml", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent ocaml", () => {
  it("acquires the script ocaml runs", () => {
    expect([...run("ocaml setup.ml\n").included]).toEqual(["setup.ml"]);
    expect([...run("ocaml -noinit setup.ml\n").included]).toEqual(["setup.ml"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("ocaml missing.ml\n").unacquired.length).toBe(1);
    expect(run("ocaml https://example.com/setup.ml\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("ocaml -version\n").unacquired).toEqual([]);
    expect(run("ocaml -help\n").unacquired).toEqual([]);
  });
});
