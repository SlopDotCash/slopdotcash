// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, it } from "vitest";
import { htmlDocumentType } from "../src/worker/document.vibe";

const citation = `spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"`;

describe("htmlDocumentType", () => {
  it(`reads a document media type before its parameters (${citation})`, () => {
    expect(["text/html", "Text/HTML; charset=utf-8", " text/html ; charset=utf-8", "text/htmlx", "application/xhtml+xml", "", null].map((value) => htmlDocumentType(value))).toEqual([true, true, true, false, false, false, false]);
  });
});
