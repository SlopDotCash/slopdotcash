// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

function stubCanvas(lengths: ReadonlyArray<number>): void {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 256, height: 128, close: vi.fn() })));
  let call = 0;
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toDataURL: (format: string) => {
        const length = lengths[Math.min(call, lengths.length - 1)] ?? 0;
        call += 1;
        return `data:${format};base64,${"a".repeat(Math.max(0, length))}`;
      },
    }),
  });
}

describe("squareImage length limit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps lowering quality until the image fits", async () => {
    stubCanvas([100, 80, 20]);
    const image = await squareImage(new Blob(["x"], { type: "image/png" }), 60);
    expect(image.length).toBeLessThanOrEqual(60);
  });

  it("refuses instead of returning an image over the limit", async () => {
    stubCanvas([100, 90, 80, 70]);
    await expect(squareImage(new Blob(["x"], { type: "image/png" }), 60)).rejects.toThrow("Choose a smaller image.");
  });
});
