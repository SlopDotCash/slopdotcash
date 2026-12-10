// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

const maxLength = 16_384;
const lengths = new Map<string, number>();

function dataUrl(side: number, quality: number): string {
  const prefix = "data:image/webp;base64,";
  const length = lengths.get(`${side}:${quality}`) ?? 1_000;
  return prefix + "A".repeat(Math.max(0, length - prefix.length));
}

function stubCanvas(): void {
  const globals = globalThis as Record<string, unknown>;
  globals.createImageBitmap = async () => ({ width: 800, height: 600, close: () => undefined });
  globals.document = {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => undefined }),
        toDataURL: (_format: string, quality: number) => dataUrl(canvas.width, quality),
      };
      return canvas;
    },
  };
}

const file = { type: "image/png" } as Blob;

describe("squareImage", () => {
  afterEach(() => {
    lengths.clear();
    const globals = globalThis as Record<string, unknown>;
    delete globals.createImageBitmap;
    delete globals.document;
  });

  it("steps quality down until a detailed image fits the length limit", async () => {
    stubCanvas();
    lengths.set("128:0.8", 24_000);
    lengths.set("128:0.5", 19_000);
    lengths.set("128:0.3", 15_000);
    const image = await squareImage(file, maxLength);
    expect(image.length).toBe(15_000);
  });

  it("steps the side down when no 128px quality fits", async () => {
    stubCanvas();
    lengths.set("128:0.8", 30_000);
    lengths.set("128:0.5", 26_000);
    lengths.set("128:0.3", 22_000);
    lengths.set("96:0.5", 17_000);
    lengths.set("64:0.5", 9_000);
    const image = await squareImage(file, maxLength);
    expect(image.length).toBe(9_000);
  });

  it("keeps the first encoding when it already fits", async () => {
    stubCanvas();
    lengths.set("128:0.8", 8_000);
    const image = await squareImage(file, maxLength);
    expect(image.length).toBe(8_000);
  });
});
