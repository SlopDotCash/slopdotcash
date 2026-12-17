// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, test, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

describe("square project image", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("keeps lowering quality until the image fits the length limit", async () => {
    const lengths: Record<number, number> = { 0.8: 900, 0.5: 700, 0.3: 400, 0.15: 200 };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: (format: string, quality: number) => `data:${format};base64,${"x".repeat((lengths[quality] ?? 0) - format.length - 13)}`,
    };
    vi.stubGlobal("createImageBitmap", async () => ({ width: 256, height: 256, close: () => undefined }));
    vi.stubGlobal("document", { createElement: () => canvas });
    const image = await squareImage(new Blob(["x"], { type: "image/png" }), 500);
    expect(image.length).toBe(400);
  });
});
