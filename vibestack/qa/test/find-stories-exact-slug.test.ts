import { describe, expect, it } from "vitest";
import { findStories, type QaStory } from "../stories.ts";

const story = (slug: string) => ({ id: slug, slug, spec: "spec/a.md", title: slug }) as QaStory;
describe("findStories exact slug", () => {
  it("matches the exact slug regardless of query casing", () => {
    const stories = [story("hello-world"), story("hello-world-again")];
    expect(findStories(stories, "HELLO-WORLD")).toEqual([stories[0]]);
  });
});
