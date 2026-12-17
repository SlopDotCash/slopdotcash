import { describe, expect, it } from "vitest";
import { listPickNames } from "../harness.ts";

describe("listPickNames", () => {
  it("avoids a parameter already named like a list pick", () => {
    expect(listPickNames("p", new Set(["p", "p__0"]))).toEqual(["p__0_", "p__1"]);
    expect(listPickNames("p", new Set(["p"]))).toEqual(["p__0", "p__1"]);
  });
});
