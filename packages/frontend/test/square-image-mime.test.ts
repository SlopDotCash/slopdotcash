// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { afterEach, describe, expect, it, vi } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

describe("squareImage media type", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("accepts a PNG type spelled in capitals with a parameter", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 10, height: 10, close: vi.fn() })));
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toDataURL: () => "data:image/webp;base64,AA==" }) });
    await expect(squareImage(new Blob(["x"], { type: "IMAGE/PNG; charset=binary" }), 1000)).resolves.toContain("data:image/webp");
  });
});
