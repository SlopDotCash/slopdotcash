// spec/contributor/installation.md, "Installation tracks verification, activation, and readback separately"
import { describe, expect, it } from "vitest";
import { testOriginRefusal } from "../src/render/installerProgram.ts";

const citation = `spec/contributor/installation.md, "Installation tracks verification, activation, and readback separately"`;

describe("testOriginRefusal", () => {
  it(`reads a localhost test origin as loopback (${citation})`, () => {
    expect(["http://127.0.0.1:8080", "http://localhost:8080", "http://app.localhost:8080", "http://localhost.:8080"].map((origin) => testOriginRefusal("apiOrigin", origin))).toEqual([undefined, undefined, undefined, undefined]);
    expect(testOriginRefusal("apiOrigin", "http://example.com:8080")).toBeDefined();
    expect(testOriginRefusal("apiOrigin", "http://.localhost:8080")).toBeDefined();
    expect(testOriginRefusal("apiOrigin", "https://localhost:8080")).toBeDefined();
  });
});
