// Spec citation: racket, guile, sbcl --script/--load, octave, gnuplot, kotlinc -script and bb (babashka) each execute the named script file exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.rkt", text: "#lang racket\n" },
  { path: "setup.scm", text: "(display 1)\n" },
  { path: "setup.lisp", text: "(print 1)\n" },
  { path: "setup.m", text: "disp(1)\n" },
  { path: "setup.gp", text: "plot x\n" },
  { path: "setup.kts", text: "println(1)\n" },
  { path: "setup.clj", text: "(println 1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent racket guile sbcl octave gnuplot kotlinc bb", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("racket setup.rkt\n").included]).toEqual(["setup.rkt"]);
    expect([...run("racket -t setup.rkt\n").included]).toEqual(["setup.rkt"]);
    expect([...run("guile setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("guile -s setup.scm\n").included]).toEqual(["setup.scm"]);
    expect([...run("sbcl --script setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("sbcl --non-interactive --load setup.lisp\n").included]).toEqual(["setup.lisp"]);
    expect([...run("octave setup.m\n").included]).toEqual(["setup.m"]);
    expect([...run("octave -q setup.m\n").included]).toEqual(["setup.m"]);
    expect([...run("gnuplot setup.gp\n").included]).toEqual(["setup.gp"]);
    expect([...run("gnuplot -c setup.gp\n").included]).toEqual(["setup.gp"]);
    expect([...run("kotlinc -script setup.kts\n").included]).toEqual(["setup.kts"]);
    expect([...run("bb setup.clj\n").included]).toEqual(["setup.clj"]);
    expect([...run("bb -f setup.clj\n").included]).toEqual(["setup.clj"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("racket missing.rkt\n").unacquired.length).toBe(1);
    expect(run("guile -s missing.scm\n").unacquired.length).toBe(1);
    expect(run("sbcl --script missing.lisp\n").unacquired.length).toBe(1);
    expect(run("octave missing.m\n").unacquired.length).toBe(1);
    expect(run("gnuplot missing.gp\n").unacquired.length).toBe(1);
    expect(run("kotlinc -script missing.kts\n").unacquired.length).toBe(1);
    expect(run("bb missing.clj\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("racket -v\n").unacquired).toEqual([]);
    expect(run("racket -e 'x'\n").unacquired).toEqual([]);
    expect(run("guile --version\n").unacquired).toEqual([]);
    expect(run("guile -c 'x'\n").unacquired).toEqual([]);
    expect(run("sbcl --version\n").unacquired).toEqual([]);
    expect(run("sbcl --eval 'x'\n").unacquired).toEqual([]);
    expect(run("octave --version\n").unacquired).toEqual([]);
    expect(run("octave --eval 'x'\n").unacquired).toEqual([]);
    expect(run("gnuplot --version\n").unacquired).toEqual([]);
    expect(run("gnuplot -e 'x'\n").unacquired).toEqual([]);
    expect(run("kotlinc -version\n").unacquired).toEqual([]);
    expect(run("bb --version\n").unacquired).toEqual([]);
    expect(run("bb -e 'x'\n").unacquired).toEqual([]);
  });
});
