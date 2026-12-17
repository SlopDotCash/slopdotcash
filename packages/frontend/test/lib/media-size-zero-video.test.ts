// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { afterEach, describe, expect, it, vi } from "vitest";
import { mediaSizeOf } from "../../src/screens/blog/mediaSize.ts";

function fakeVideo(width: number, height: number) {
  const element = { videoWidth: width, videoHeight: height, preload: "", onloadedmetadata: null as null | (() => void), onerror: null as null | (() => void) };
  Object.defineProperty(element, "src", { set: () => element.onloadedmetadata?.() });
  vi.stubGlobal("document", { createElement: () => element });
  vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:fake", revokeObjectURL: () => undefined });
}

afterEach(() => vi.unstubAllGlobals());

describe("mediaSizeOf", () => {
  it("rejects a video with no picture instead of reporting a zero size", async () => {
    fakeVideo(0, 0);
    await expect(mediaSizeOf(new File([], "clip.mp4"), true)).rejects.toThrow("The video could not be read.");
  });

  it("reports the size of a video with a picture", async () => {
    fakeVideo(640, 360);
    await expect(mediaSizeOf(new File([], "clip.mp4"), true)).resolves.toEqual({ width: 640, height: 360 });
  });
});
