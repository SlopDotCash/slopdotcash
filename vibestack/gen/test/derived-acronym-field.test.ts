import { describe, expect, it } from "vitest";
import { derivedField } from "../kinds.ts";

describe("derivedField acronyms", () => {
  it("lowercases a leading acronym as one word", () => {
    expect(derivedField("derivedURL")).toBe("url");
    expect(derivedField("derivedURLValue")).toBe("urlValue");
    expect(derivedField("derivedIOError")).toBe("ioError");
    expect(derivedField("derivedSeed")).toBe("seed");
    expect(derivedField("derivedA")).toBe("a");
  });
});
