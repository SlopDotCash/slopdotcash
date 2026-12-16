import { describe, expect, it } from "vitest";
import { cacheCredentials } from "../../toolchain.ts";

describe("cacheCredentials", () => {
  it("recognizes the declared cache endpoint with a trailing slash", () => {
    const credentials = { apiUrl: "https://cache.example/api", writeToken: "secret" };
    expect(cacheCredentials({}, [], "https://cache.example/api/", credentials)).toEqual({ TURBO_API: "https://cache.example/api", TURBO_TOKEN: "secret" });
    expect(cacheCredentials({}, [], "https://cache.example/other/", credentials)).toEqual({});
    expect(cacheCredentials({ TURBO_TOKEN: "given" }, [], "https://cache.example/api/", credentials)).toEqual({ TURBO_TOKEN: "given" });
  });
});
