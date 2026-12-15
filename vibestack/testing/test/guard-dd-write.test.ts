import { describe, expect, it } from "vitest";
import { shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts dd's of= operand as a write", () => {
    expect(shellWrites("dd if=/dev/zero of=gen/f bs=1 count=1", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && dd of=f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count dd's input or other operands as writes", () => {
    expect(shellWrites("dd if=gen/f of=/dev/null", "/repo")).toEqual(["/dev/null"]);
    expect(shellWrites("dd if=gen/f bs=1", "/repo")).toEqual([]);
  });
});
