// Spec citation: ccl --load, clisp, ecl --load, gosh and chicken-csi/csi each execute the named script file exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lisp", text: "(print 1)\n" },
  { path: "setup.scm", text: "(display 1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent ccl clisp ecl gosh chicken-csi", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("ccl --load setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("ccl --batch -l setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("clisp setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("clisp -q -i setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("ecl --load setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("ecl -norc -l setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("gosh setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("gosh -b -l setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("chicken-csi setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("csi -s setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("csi -b -script setup.scm\n").included]).toEqual(["setup.scm"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("ccl --load missing.lisp\n").unacquired.length).toBe(1);
    expect(run("clisp missing.lisp\n").unacquired.length).toBe(1);
    expect(run("ecl --load missing.lisp\n").unacquired.length).toBe(1);
    expect(run("gosh missing.scm\n").unacquired.length).toBe(1);
    expect(run("chicken-csi missing.scm\n").unacquired.length).toBe(1);
    expect(run("csi -s missing.scm\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("ccl --version\n").unacquired).toEqual([]);
    expect(run("ccl --eval 'x'\n").unacquired).toEqual([]);
    expect(run("clisp --version\n").unacquired).toEqual([]);
    expect(run("clisp -x 'x'\n").unacquired).toEqual([]);
    expect(run("ecl --version\n").unacquired).toEqual([]);
    expect(run("ecl --eval 'x'\n").unacquired).toEqual([]);
    expect(run("gosh -V\n").unacquired).toEqual([]);
    expect(run("gosh -e 'x'\n").unacquired).toEqual([]);
    expect(run("chicken-csi -version\n").unacquired).toEqual([]);
    expect(run("csi -e 'x'\n").unacquired).toEqual([]);
  });
});
