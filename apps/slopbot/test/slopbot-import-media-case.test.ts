// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { acceptsStream, mediaTypeOf } from "../src/import/routes.vibe";

const request = (headers: Record<string, string>) => ({ headers }) as Parameters<typeof mediaTypeOf>[0];

describe("import media types", () => {
  it("reads the declared media type without its case or parameters", () => {
    expect(mediaTypeOf(request({ "content-type": "Multipart/Form-Data; boundary=abc" }))).toBe("multipart/form-data");
    expect(mediaTypeOf(request({ "content-type": " application/JSON ; charset=utf-8" }))).toBe("application/json");
    expect(acceptsStream(request({ accept: "Application/X-Ndjson" }))).toBe(true);
    expect(acceptsStream(request({ accept: "text/html, application/x-ndjson; q=0.5" }))).toBe(true);
    expect(acceptsStream(request({ accept: "application/x-ndjson; q=0" }))).toBe(false);
    expect(acceptsStream(request({ accept: "text/html" }))).toBe(false);
  });
});
