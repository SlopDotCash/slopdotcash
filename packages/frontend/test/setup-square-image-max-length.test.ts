// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

function stubCanvas(lengths: Record<string, number>) {
  vi.stubGlobal("createImageBitmap", async () => ({ width: 256, height: 256, close: () => undefined }));
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: (format: string, quality: number) => {
        const head = `data:${format};base64,`;
        return head + "x".repeat(Math.max(0, (lengths[String(quality)] ?? 0) - head.length));
      },
    }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("square setup image length", () => {
  it("returns the lower-quality image when it fits", async () => {
    stubCanvas({ "0.8": 100, "0.5": 40 });
    await expect(squareImage(new Blob([], { type: "image/png" }), 50)).resolves.toHaveLength(40);
  });
  it("refuses an image still over the maximum after recompression", async () => {
    stubCanvas({ "0.8": 100, "0.5": 60 });
    await expect(squareImage(new Blob([], { type: "image/png" }), 50)).rejects.toThrow("Choose a smaller image.");
  });
});
