// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

function stubCanvas(webpSupported: boolean) {
  const calls: string[] = [];
  const context = {
    fillStyle: "",
    fillRect: () => calls.push(`fillRect:${context.fillStyle}`),
    drawImage: () => calls.push("drawImage"),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: (format: string) => {
      calls.push(`toDataURL:${format}`);
      if (format === "image/webp") return webpSupported ? "data:image/webp;base64,AAAA" : "data:image/png;base64,AAAA";
      return "data:image/jpeg;base64,AAAA";
    },
  };
  vi.stubGlobal("createImageBitmap", async () => ({ width: 200, height: 100, close: () => undefined }));
  vi.stubGlobal("document", { createElement: () => canvas });
  return calls;
}

describe("square project image", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("paints a white ground before the JPEG fallback so transparency does not turn black", async () => {
    const calls = stubCanvas(false);
    const image = await squareImage(new Blob(["x"], { type: "image/png" }), 16_384);
    expect(image).toBe("data:image/jpeg;base64,AAAA");
    expect(calls.indexOf("fillRect:#fff")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("fillRect:#fff")).toBeLessThan(calls.indexOf("drawImage"));
  });

  it("keeps transparency when WebP encoding is available", async () => {
    const calls = stubCanvas(true);
    const image = await squareImage(new Blob(["x"], { type: "image/png" }), 16_384);
    expect(image).toBe("data:image/webp;base64,AAAA");
    expect(calls.some((call) => call.startsWith("fillRect"))).toBe(false);
  });
});
