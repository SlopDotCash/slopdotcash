import { describe, expect, test } from "vitest";
import { binSpawn } from "../src/spawnBin.ts";

describe("windows .cmd bin spawn", () => {
  test("a .cmd shim on win32 goes through the shell with every argument quoted for cmd.exe", () => {
    const bin = "C:\\Users\\A & B\\repo\\node_modules\\.bin\\vite.cmd";
    const plan = binSpawn(bin, ["--host", "0.0.0.0", "--config", "C:\\my dir\\100%\\alchemy.run.ts"], "win32");
    expect(plan.shell).toBe(true);
    expect(plan.command).toBe('"C:\\Users\\A & B\\repo\\node_modules\\.bin\\vite.cmd"');
    expect(plan.args).toEqual(["--host", "0.0.0.0", "--config", '"C:\\my dir\\100"^%"\\alchemy.run.ts"']);
  });

  test("a .bat shim on win32 also goes through the shell", () => {
    const plan = binSpawn("C:\\tools\\alchemy.bat", ["deploy"], "win32");
    expect(plan.shell).toBe(true);
    expect(plan.command).toBe("C:\\tools\\alchemy.bat");
    expect(plan.args).toEqual(["deploy"]);
  });

  test("posix and win32 .exe bins spawn directly without a shell", () => {
    expect(binSpawn("/repo/node_modules/.bin/vite", ["--host", "a b"], "linux")).toEqual({
      command: "/repo/node_modules/.bin/vite",
      args: ["--host", "a b"],
      shell: false,
    });
    expect(binSpawn("C:\\tools\\alchemy.exe", ["deploy"], "win32")).toEqual({
      command: "C:\\tools\\alchemy.exe",
      args: ["deploy"],
      shell: false,
    });
  });

  test("an argument cmd.exe cannot carry is refused instead of passed through", () => {
    expect(() => binSpawn("C:\\tools\\vite.cmd", ["--host", "bad\narg"], "win32")).toThrow();
  });
});
