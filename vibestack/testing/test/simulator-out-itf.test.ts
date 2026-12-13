import { describe, expect, it } from "vitest";
import { expandOutItf } from "../../simulator.ts";

describe("expandOutItf", () => {
  it("inserts the trace index in the filename, preserving dotted directories", () => {
    expect(expandOutItf("out.v1/trace.itf.json", 0, true)).toBe("out.v1/trace0.itf.json");
    expect(expandOutItf("a.b/c.d/trace.itf.json", 2, true)).toBe("a.b/c.d/trace2.itf.json");
    expect(expandOutItf("out.v1/trace", 1, true)).toBe("out.v1/trace1");
  });

  it("keeps the normal cases unchanged", () => {
    expect(expandOutItf("trace.itf.json", 0, true)).toBe("trace0.itf.json");
    expect(expandOutItf("out/trace.itf.json", 3, true)).toBe("out/trace3.itf.json");
    expect(expandOutItf("out.v1/trace-{seq}.itf.json", 4, true)).toBe("out.v1/trace-4.itf.json");
    expect(expandOutItf("out.v1/trace.itf.json", 0, false)).toBe("out.v1/trace.itf.json");
  });
});
