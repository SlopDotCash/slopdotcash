import { describe, expect, it } from "vitest";
import { saveDue, type ImageFacts } from "../image.ts";

const now = Date.parse("2026-12-18T00:00:00Z");
const image: ImageFacts = {
  name: "img", savedAt: "2026-12-01T00:00:00Z", setup: "s", provision: "p",
  node: "26", specResults: 0, depot: "/home/x/depot",
};
const box = { setup: "s", provision: "p", node: "26", specResults: 0, depot: "/elsewhere/depot" };

describe("saveDue home prefix", () => {
  it("recognises a shared depot when home has a trailing slash", () => {
    expect(saveDue(image, box, now, "/home/x/")).toBeNull();
    expect(saveDue(image, box, now, "/home/x")).toBeNull();
  });
  it("recognises a shared depot when home is the root", () => {
    expect(saveDue({ ...image, depot: "/depot" }, { ...box, depot: "relative/depot" }, now, "/")).toBeNull();
  });
  it("still saves when the box depot is shared too", () => {
    expect(saveDue(image, { ...box, depot: "/home/x/other" }, now, "/home/x/")).toBe("age");
  });
});
