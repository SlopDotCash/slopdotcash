// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { framing } from "../src/artifacts/media.ts";

describe("Content-Range only frames a 206 response", () => {
  it("refuses a Content-Range header on a 200 response instead of reading the full body as a partial range", () => {
    const bytes = new Uint8Array(100);
    const result = framing({
      status: 200,
      contentLength: "100",
      contentRange: "bytes 0-99/200",
      bytes,
      ended: true,
    });

    expect(result.complete).toBe(false);
    expect(result.lengthError).not.toBeNull();
  });

  it("still frames the same headers as a partial range on a 206 response", () => {
    const bytes = new Uint8Array(100);
    const result = framing({
      status: 206,
      contentLength: "100",
      contentRange: "bytes 0-99/200",
      bytes,
      ended: true,
    });

    expect(result).toEqual({ complete: false, totalBytes: 200, lengthError: null });
  });
});
