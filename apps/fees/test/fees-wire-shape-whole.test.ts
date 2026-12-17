import { describe, expect, it } from "vitest";
import { arrayShape, shapeWellFormed, unsignedShape } from "../src/kernels/jupiterWire.ts";
const shape = (kind: number, patch: object) => ({ kind, width: 0, child: 0, first: 0, count: 0, ...patch });
describe("wire shape whole", () => {
  it("a fractional width or child is not well formed", () => {
    expect(shapeWellFormed(shape(unsignedShape, { width: 1.5 }), 1, 0)).toBe(false);
    expect(shapeWellFormed(shape(arrayShape, { child: 0.5, count: 1 }), 1, 0)).toBe(false);
    expect(shapeWellFormed(shape(unsignedShape, { width: 8 }), 1, 0)).toBe(true);
  });
});
