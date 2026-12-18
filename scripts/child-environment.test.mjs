import { describe, expect, it } from "vitest";
import { childEnvironment } from "./child-environment.mjs";

describe("childEnvironment on Windows", () => {
  it("keeps the variables Windows subprocesses need to start", () => {
    const environment = childEnvironment({
      SystemRoot: "C:\\Windows",
      PATHEXT: ".COM;.EXE;.BAT;.CMD",
      ComSpec: "C:\\Windows\\system32\\cmd.exe",
      GITHUB_TOKEN: "secret",
    });
    expect(environment.SystemRoot).toBe("C:\\Windows");
    expect(environment.PATHEXT).toBe(".COM;.EXE;.BAT;.CMD");
    expect(environment.ComSpec).toBe("C:\\Windows\\system32\\cmd.exe");
    expect(environment.GITHUB_TOKEN).toBeUndefined();
  });
});
