// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { afterEach, describe, expect, it, vi } from "vitest";
import { mediaSizeOf } from "../src/screens/blog/mediaSize.ts";

describe("media size with no pixels", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("refuses an empty image and still closes the bitmap", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 0, height: 64, close })));
    await expect(mediaSizeOf(new File([], "empty.png", { type: "image/png" }), false)).rejects.toThrow("The image could not be read.");
    expect(close).toHaveBeenCalledOnce();
  });
  it("measures a real image as before", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 320, height: 200, close })));
    await expect(mediaSizeOf(new File([], "real.png", { type: "image/png" }), false)).resolves.toEqual({ width: 320, height: 200 });
    expect(close).toHaveBeenCalledOnce();
  });
});
