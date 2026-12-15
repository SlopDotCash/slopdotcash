import { describe, expect, it } from "vitest";
import { cacheCredentials } from "../../toolchain.ts";

const credentials = { apiUrl: "https://cache.example.com", writeToken: "secret" };

describe("cacheCredentials", () => {
  it("recognises the credentials' endpoint in its other spellings", () => {
    for (const declared of ["https://cache.example.com/", "https://cache.example.com:443", "https://CACHE.example.com"]) {
      expect(cacheCredentials({}, [], declared, credentials)).toEqual({
        TURBO_API: "https://cache.example.com",
        TURBO_TOKEN: "secret",
      });
    }
  });

  it("still withholds the token from another endpoint", () => {
    for (const declared of ["https://cache.example.com/other", "https://evil.example.com", "http://cache.example.com"]) {
      expect(cacheCredentials({}, [], declared, credentials)).toEqual({});
    }
  });
});
