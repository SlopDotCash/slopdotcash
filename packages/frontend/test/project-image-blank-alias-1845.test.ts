// spec/frontend/presentation.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { imageOf, type ListedProject } from "../src/screens/home/listing.ts";

const project = (aliases: ReadonlyArray<string>): ListedProject =>
  ({ repositories: [{ id: "slopcash/slopdotcash", aliases }] }) as unknown as ListedProject;

describe("project image", () => {
  it("falls back to the repository owner when the last alias names none", () => {
    expect(imageOf(project([""]))).toBe("https://avatars.githubusercontent.com/slopcash?size=96");
    expect(imageOf(project(["/slopdotcash"]))).toBe("https://avatars.githubusercontent.com/slopcash?size=96");
  });
  it("still prefers an alias that names an owner", () => {
    expect(imageOf(project(["oldowner/slopdotcash"]))).toBe("https://avatars.githubusercontent.com/oldowner?size=96");
    expect(imageOf(project([]))).toBe("https://avatars.githubusercontent.com/slopcash?size=96");
  });
});
