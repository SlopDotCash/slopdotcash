import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

const judge = (text: string) => judgeBody(
  { status: 200, contentType: "text/plain", contentLength: undefined, contentRange: undefined, bytes: new TextEncoder().encode(text), ended: true },
  { rowId: "records", expectedKind: "document", extension: ".txt", fullContentLimit: undefined },
);

describe("document html sniff", () => {
  it("a header element is document text, an html element is a page", () => {
    const body = "alpha record one\nbeta record two\ngamma record three\ndelta record four\n";
    expect(judge(`<header>\n${body}`).valid).toBe(true);
    expect(judge(`<html>\n${body}`).valid).toBe(false);
    expect(judge(`<head>\n${body}`).valid).toBe(false);
  });
});
