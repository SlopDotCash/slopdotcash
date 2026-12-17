import { describe, expect, it } from "vitest";
import { slopPerStableScaled } from "../src/kernels/poolPrice.ts";
describe("negative pool price", () => {
  it("a negative pool sqrt price names no price", () => {
    expect(slopPerStableScaled(-79228162514264337593543950336n)).toBe(0n);
    expect(slopPerStableScaled(0n)).toBe(0n);
    expect(slopPerStableScaled(79228162514264337593543950336n)).toBe(1000000n);
  });
});
