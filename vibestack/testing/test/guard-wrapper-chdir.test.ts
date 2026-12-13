import { describe, expect, it } from "vitest";
import { shellDeletes, shellWrites } from "../../guard.ts";

describe("guard wrapper chdir", () => {
  it("resolves tee and delete operands in the wrapper directory", () => {
    expect(shellWrites("env --chdir=gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env -Cgen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("sudo -D gen rm test/x", "/repo")).toEqual(["/repo/gen/test/x"]);
    expect(shellDeletes("sudo --chdir gen unlink x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellDeletes("env -C apps sudo -D web rm x", "/repo")).toEqual(["/repo/apps/web/x"]);
  });

  it("keeps shell redirections and later segments in the shell directory", () => {
    expect(shellWrites("env --chdir=gen echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellDeletes("env -C gen cd other && rm x", "/repo")).toEqual(["/repo/x"]);
    expect(shellDeletes("env -uC rm x", "/repo")).toEqual(["/repo/x"]);
    expect(shellDeletes("cd gen && rm x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellDeletes("rm x", "/repo")).toEqual(["/repo/x"]);
  });
});
