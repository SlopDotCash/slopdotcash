import { describe, expect, it } from "vitest";
import { shellDeletes, shellWrites } from "../../guard.ts";

describe("dash-named operands after --", () => {
  it("counts them as files written and deleted", () => {
    expect(shellWrites("tee -- -gen/f", "/repo")).toEqual(["/repo/-gen/f"]);
    expect(shellDeletes("rm -- -x.test.ts", "/repo")).toEqual(["/repo/-x.test.ts"]);
    expect(shellDeletes("git rm -- -x.test.ts", "/repo")).toEqual(["/repo/-x.test.ts"]);
  });
  it("still skips options before --", () => {
    expect(shellWrites("tee -a gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("rm -f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
