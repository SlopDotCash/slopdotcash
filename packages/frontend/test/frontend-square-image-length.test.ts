import { describe, expect, it } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";
describe("square image length", () => {
  it("keeps lowering quality until the image fits", async () => {
    const globals = globalThis as Record<string, unknown>;
    globals.createImageBitmap = async () => ({ width: 10, height: 10, close: () => undefined });
    globals.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => undefined }),
        toDataURL: (format: string, quality: number) => `data:${format};` + "x".repeat(quality > 0.3 ? 100 : 10),
      }),
    };
    const image = await squareImage(new Blob([], { type: "image/png" }), 50);
    expect(image.length).toBeLessThanOrEqual(50);
  });
});
