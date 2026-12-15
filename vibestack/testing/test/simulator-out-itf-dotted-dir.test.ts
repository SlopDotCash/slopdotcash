import { describe, expect, it } from "vitest";
import { expandOutItf } from "../../simulator.ts";

describe("expandOutItf", () => {
  it("numbers the trace file, not a dotted directory above it", () => {
    expect(expandOutItf("runs.v2/trace.itf.json", 3, true)).toBe("runs.v2/trace3.itf.json");
    expect(expandOutItf("trace.itf.json", 3, true)).toBe("trace3.itf.json");
    expect(expandOutItf("runs.v2/trace", 3, true)).toBe("runs.v2/trace3");
    expect(expandOutItf("trace-{seq}.itf.json", 3, true)).toBe("trace-3.itf.json");
  });
});
