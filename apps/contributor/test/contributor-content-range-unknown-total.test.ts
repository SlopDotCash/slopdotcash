// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { framing } from "../src/artifacts/media.ts";

const citation = 'spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"';

describe("framing", () => {
  it(`reads a Content-Range with an unknown total as an incomplete range (${citation})`, () => {
    expect(framing({ status: 206, contentLength: "100", contentRange: "bytes 0-99/*", bytes: new Uint8Array(100), ended: true })).toEqual({
      complete: false,
      totalBytes: null,
      lengthError: null,
    });
    expect(framing({ status: 206, contentLength: undefined, contentRange: "bytes 0-99/*", bytes: new Uint8Array(100), ended: true })).toEqual({
      complete: false,
      totalBytes: null,
      lengthError: null,
    });
    expect(framing({ status: 206, contentLength: "100", contentRange: "bytes 0-99/500", bytes: new Uint8Array(100), ended: true })).toEqual({
      complete: false,
      totalBytes: 500,
      lengthError: null,
    });
    expect(framing({ status: 206, contentLength: "50", contentRange: "bytes 0-99/*", bytes: new Uint8Array(100), ended: true }).totalBytes).toBeNull();
  });

  it(`still refuses a malformed Content-Range (${citation})`, () => {
    expect(framing({ status: 206, contentLength: "100", contentRange: "bytes 0-99/x", bytes: new Uint8Array(100), ended: true }).lengthError).not.toBeNull();
    expect(framing({ status: 206, contentLength: "100", contentRange: "bytes 0-99/50", bytes: new Uint8Array(100), ended: true }).lengthError).not.toBeNull();
  });
});
