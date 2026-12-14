// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { describe, expect, it } from "vitest";
import { squareImage } from "../src/screens/setup/fields/canvas.ts";

describe("square image length limit", () => {
  it("refuses a limit no encoded image can be measured against", async () => {
    const file = new Blob(["x"], { type: "image/png" });
    await expect(squareImage(file, Number.NaN)).rejects.toThrow("Image length limit is invalid.");
    await expect(squareImage(file, Number.POSITIVE_INFINITY)).rejects.toThrow("Image length limit is invalid.");
    await expect(squareImage(file, 0)).rejects.toThrow("Image length limit is invalid.");
    await expect(squareImage(file, -1)).rejects.toThrow("Image length limit is invalid.");
  });
});
