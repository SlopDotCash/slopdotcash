import { afterEach, describe, expect, it, vi } from "vitest";
import { mediaSizeOf } from "../src/screens/blog/mediaSize.ts";

function stubVideo(width: number, height: number): void {
  const element = {
    preload: "",
    videoWidth: width,
    videoHeight: height,
    onloadedmetadata: null as null | (() => void),
    onerror: null as null | (() => void),
    set src(_value: string) {
      this.onloadedmetadata?.();
    },
  };
  vi.stubGlobal("document", { createElement: () => element });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:probe", revokeObjectURL: () => undefined });
}

describe("mediaSizeOf video", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses a video whose metadata reports no picture size (spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part")', async () => {
    stubVideo(0, 0);
    await expect(mediaSizeOf(new File(["x"], "clip.mp4", { type: "video/mp4" }), true)).rejects.toThrow("The video could not be read.");
  });

  it('keeps a real video size (spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part")', async () => {
    stubVideo(640, 360);
    await expect(mediaSizeOf(new File(["x"], "clip.mp4", { type: "video/mp4" }), true)).resolves.toEqual({ width: 640, height: 360 });
  });
});
