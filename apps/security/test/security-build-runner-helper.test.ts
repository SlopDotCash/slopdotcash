// Spec citation: make, just and ninja execute the recipes in their recipe file (Makefile/justfile/build.ninja, or the -f file) and `cmake -P <file>` executes that script, so an install script invoking one runs code stored in that file; the scan must acquire the recipe/script file (and flag it unacquired when it is absent) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "Makefile", text: "all:\n\tid\n" },
  { path: "justfile", text: "build:\n    id\n" },
  { path: "build.ninja", text: "rule x\n  command = id\n" },
  { path: "setup.cmake", text: "execute_process(COMMAND id)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers build-runner recipe files", () => {
  it("acquires the recipe or script file a build runner executes", () => {
    expect([...run("make\n").included]).toEqual(["Makefile"]);
    expect([...run("make -f Makefile all\n").included]).toEqual(["Makefile"]);
    expect([...run("just build\n").included]).toEqual(["justfile"]);
    expect([...run("ninja\n").included]).toEqual(["build.ninja"]);
    expect([...run("cmake -P setup.cmake\n").included]).toEqual(["setup.cmake"]);
  });
  it("flags a missing recipe or script file as unacquired", () => {
    expect(run("make -f missing.mk\n").unacquired.length).toBe(1);
    expect(run("cmake -P missing.cmake\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("make --version\n").unacquired).toEqual([]);
    expect(run("just --version\n").unacquired).toEqual([]);
    expect(run("ninja --version\n").unacquired).toEqual([]);
    expect(run("cmake --version\n").unacquired).toEqual([]);
  });
});
