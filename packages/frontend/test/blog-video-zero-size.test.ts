// spec/frontend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { afterEach, describe, expect, it, vi } from "vitest";
import { mediaSizeOf } from "../src/screens/blog/mediaSize.ts";

interface FakeVideo {
  preload: string;
  src: string;
  videoWidth: number;
  videoHeight: number;
  onloadedmetadata: (() => void) | null;
  onerror: (() => void) | null;
}

function stubVideo(videoWidth: number, videoHeight: number): FakeVideo {
  const element: FakeVideo = {
    preload: "",
    src: "",
    videoWidth,
    videoHeight,
    onloadedmetadata: null,
    onerror: null,
  };
  vi.stubGlobal("document", { createElement: () => element });
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:fake",
    revokeObjectURL: () => undefined,
  });
  return element;
}

describe("blog media size", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("refuses an audio-only video whose metadata reports a 0x0 track", async () => {
    const element = stubVideo(0, 0);
    const pending = mediaSizeOf({} as File, true);
    element.onloadedmetadata?.();
    await expect(pending).rejects.toThrow("The video could not be read.");
  });

  it("still reads the size of a video with a real track", async () => {
    const element = stubVideo(640, 360);
    const pending = mediaSizeOf({} as File, true);
    element.onloadedmetadata?.();
    await expect(pending).resolves.toEqual({ width: 640, height: 360 });
  });
});
