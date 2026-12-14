// spec/security/admission.md, "Acquisition binds one shallow fetch of the exact commit"
import { describe, expect, it } from "vitest";
import { remoteOf } from "../src/scanner/acquire/objects.ts";

const citation = `spec/security/admission.md, "Acquisition binds one shallow fetch of the exact commit"`

describe("remoteOf", () => {
  it(`reads loopback test remotes in every loopback spelling (${citation})`, () => {
    expect(["http://127.0.0.1/repo.git", "http://127.0.0.2/repo.git", "http://localhost/repo.git", "http://app.localhost/repo.git", "http://localhost./repo.git", "http://[::1]/repo.git", "http://example.com/repo.git", "http://localhost.evil.example/repo.git", "https://localhost/repo.git"].map((value) => remoteOf("owner/repo", value)?.protocol)).toEqual(["http", "http", "http", "http", "http", "http", undefined, undefined, undefined]);
  })
})
