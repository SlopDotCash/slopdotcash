// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

describe("square project image with no pixels", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("is refused clearly and the bitmap is still closed", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 0, height: 128, close })));
    await expect(squareImage(new Blob([], { type: "image/png" }), 1000)).rejects.toThrow("The image could not be read.");
    expect(close).toHaveBeenCalledOnce();
  });
});
