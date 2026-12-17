import { describe, expect, it } from "vitest";
import { pkcs8FromPem } from "../src/webcrypto.ts";
describe("pem header lines",()=>{
  it("a pem key with header lines still reads",()=>{
    expect([...pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nComment: test\n\nAQID\n-----END PRIVATE KEY-----")]).toEqual([1,2,3]);
    expect([...pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAQID\n-----END PRIVATE KEY-----")]).toEqual([1,2,3]);
  });
});
