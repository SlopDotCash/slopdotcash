import { describe, expect, it } from "vitest";
import { reviewHeading } from "../src/page/Build.tsx";

describe("reviewHeading", () => {
  it("keeps a heading that itself holds a double space", () => {
    expect(reviewHeading("spec/order.md:12  Story: Pay  in full")).toBe("Story: Pay  in full");
    expect(reviewHeading("spec/order.md  ## Story: Pay  in full")).toBe("Story: Pay  in full");
  });
  it("leaves a bare file where alone", () => {
    expect(reviewHeading("spec/order.md")).toBe("spec/order.md");
  });
});
