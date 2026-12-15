import { describe, expect, it } from "vitest";
import { prototypeUrl } from "../src/page/studio.ts";

describe("prototypeUrl", () => {
  it("a dot segment stays inside the prototype slot", () => {
    expect(prototypeUrl(1, "tok", "../secret.html", "h")).toBe("/prototypes/tok/1/%2E%2E/secret.html?h=h");
    expect(prototypeUrl(1, "tok", "a/./b.html", "h")).toBe("/prototypes/tok/1/a/%2E/b.html?h=h");
    expect(prototypeUrl(1, "tok", "a/b.html", "h")).toBe("/prototypes/tok/1/a/b.html?h=h");
  });
});
