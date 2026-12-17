import { describe, expect, it } from "vitest";
import { decodeHtmlEntities } from "../src/prototypes.ts";

describe("decodeHtmlEntities", () => {
  it("leaves a surrogate numeric entity as written", () => {
    expect(decodeHtmlEntities("&#xD800; &#65;")).toBe("&#xD800; A");
  });
});
