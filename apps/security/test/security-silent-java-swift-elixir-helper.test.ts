// Spec citation: java (single-file source launch and -jar), swift, elixir, groovy, scala/scala-cli, runhaskell/runghc, ocaml and crystal run each execute the named script file exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.java", text: "class Setup {}\n" },
  { path: "setup.jar", text: "jar\n" },
  { path: "setup.swift", text: "print(1)\n" },
  { path: "setup.exs", text: "IO.puts(1)\n" },
  { path: "setup.groovy", text: "println 1\n" },
  { path: "setup.scala", text: "println(1)\n" },
  { path: "setup.hs", text: "main = pure ()\n" },
  { path: "setup.ml", text: "print_int 1\n" },
  { path: "setup.cr", text: "puts 1\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent java swift elixir groovy scala haskell ocaml crystal", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("java setup.java\n").included]).toEqual(["setup.java"]);
    expect([...run("java --source 21 setup.java\n").included]).toEqual(["setup.java"]);
    expect([...run("java -jar setup.jar\n").included]).toEqual(["setup.jar"]);
    expect([...run("swift setup.swift\n").included]).toEqual(["setup.swift"]);
    expect([...run("elixir setup.exs\n").included]).toEqual(["setup.exs"]);
    expect([...run("elixir --no-halt setup.exs\n").included]).toEqual(["setup.exs"]);
    expect([...run("groovy setup.groovy\n").included]).toEqual(["setup.groovy"]);
    expect([...run("scala setup.scala\n").included]).toEqual(["setup.scala"]);
    expect([...run("scala run setup.scala\n").included]).toEqual(["setup.scala"]);
    expect([...run("scala-cli run setup.scala\n").included]).toEqual(["setup.scala"]);
    expect([...run("runhaskell setup.hs\n").included]).toEqual(["setup.hs"]);
    expect([...run("runghc setup.hs\n").included]).toEqual(["setup.hs"]);
    expect([...run("ocaml setup.ml\n").included]).toEqual(["setup.ml"]);
    expect([...run("crystal run setup.cr\n").included]).toEqual(["setup.cr"]);
    expect([...run("crystal run --release setup.cr\n").included]).toEqual(["setup.cr"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("java missing.java\n").unacquired.length).toBe(1);
    expect(run("swift missing.swift\n").unacquired.length).toBe(1);
    expect(run("elixir missing.exs\n").unacquired.length).toBe(1);
    expect(run("groovy missing.groovy\n").unacquired.length).toBe(1);
    expect(run("scala run missing.scala\n").unacquired.length).toBe(1);
    expect(run("runhaskell missing.hs\n").unacquired.length).toBe(1);
    expect(run("ocaml missing.ml\n").unacquired.length).toBe(1);
    expect(run("crystal run missing.cr\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("java -version\n").unacquired).toEqual([]);
    expect(run("swift --version\n").unacquired).toEqual([]);
    expect(run("elixir --version\n").unacquired).toEqual([]);
    expect(run("elixir -e 'x'\n").unacquired).toEqual([]);
    expect(run("groovy -e 'x'\n").unacquired).toEqual([]);
    expect(run("scala -e 'x'\n").unacquired).toEqual([]);
    expect(run("runhaskell --version\n").unacquired).toEqual([]);
    expect(run("ocaml -version\n").unacquired).toEqual([]);
    expect(run("crystal --version\n").unacquired).toEqual([]);
    expect(run("crystal build setup.cr\n").unacquired).toEqual([]);
  });
});
