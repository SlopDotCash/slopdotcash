import { describe, expect, it } from "vitest";
import { workingSet } from "../project.ts";

describe("workingSet", () => {
  it("reads stat fields with trailing whitespace or CRLF", () => {
    expect(workingSet(1000, "file 400\r\nshmem 50\r\n")).toBe(650);
    expect(workingSet(1000, "file 400 \nshmem 50 \n")).toBe(650);
  });
  it("keeps the plain form and clamps a non-finite current", () => {
    expect(workingSet(1000, "file 400\nshmem 50\n")).toBe(650);
    expect(workingSet(Number.NaN, "file 400\nshmem 50\n")).toBe(0);
  });
});
