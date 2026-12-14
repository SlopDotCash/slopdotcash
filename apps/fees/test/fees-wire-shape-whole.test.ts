// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shapeWellFormed, type WireShape } from "../src/kernels/jupiterWire.ts";

const shape = (fields: Partial<WireShape>): WireShape => ({ kind: 0, width: 0, child: 0, first: 0, count: 0, ...fields });

describe("wire shape fields", () => {
  it("refuses a shape naming no whole field", () => {
    expect(shapeWellFormed(shape({ kind: 0, width: 1.5 }), 1, 0)).toBe(false);
    expect(shapeWellFormed(shape({ kind: 3, child: 0.5 }), 1, 0)).toBe(false);
    expect(shapeWellFormed(shape({ kind: 5, child: 0, count: 1.5 }), 1, 0)).toBe(false);
    expect(shapeWellFormed(shape({ kind: 6, first: 0.5, count: 1 }), 1, 2)).toBe(false);
    expect(shapeWellFormed(shape({ kind: 7, first: 0, count: 1.5 }), 1, 2)).toBe(false);
    expect(shapeWellFormed(shape({ kind: 0, width: 8 }), 1, 0)).toBe(true);
    expect(shapeWellFormed(shape({ kind: 6, first: 0, count: 2 }), 1, 2)).toBe(true);
  });
});
