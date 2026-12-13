import { describe, expect, it } from "vitest";
import { highestMajor } from "../../doctor.ts";

describe("highestMajor", () => {
  it("reads the major version of a workspace: range", () => {
    expect(highestMajor("workspace:^3.2.0")).toBe(3);
    expect(highestMajor("workspace:~3")).toBe(3);
    expect(highestMajor("workspace:^4.0.0")).toBe(4);
    expect(highestMajor("workspace:*")).toBeUndefined();
    expect(highestMajor("^3.2.0")).toBe(3);
    expect(highestMajor("file:../x")).toBeUndefined();
  });
});
