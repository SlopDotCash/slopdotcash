import { afterEach, describe, expect, it } from "vitest";
import { createXOAuthEmulator, type XOAuthEmulator } from "../src/testing/emulate/xOAuth.ts";

const formComponent = (value: string): string => new URLSearchParams([["x", value]]).toString().slice(2);
const basic = (clientId: string, clientSecret: string): string =>
  `Basic ${Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64")}`;

describe("X OAuth emulator client authentication", () => {
  let emulator: XOAuthEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('reads form-encoded Basic credentials and refuses malformed percent escapes as invalid_client (spec/backend/xConnection.md, "The verified X ID is reserved forever to the first GitHub identity that links it")', async () => {
    emulator = await createXOAuthEmulator();
    emulator.registerClient("client id", "s3cr3t value+100%");
    emulator.registerClient("plain", "secret");
    const revoke = async (authorization: string): Promise<number> => {
      const response = await fetch(`${emulator?.origin}/2/oauth2/revoke`, {
        method: "POST",
        headers: { authorization, "content-type": "application/x-www-form-urlencoded" },
        body: "token=unknown",
      });
      await response.text();
      return response.status;
    };

    // RFC 6749 Appendix B: the client form-encodes each credential before
    // base64, so a space arrives as "+" and a literal "+" or "%" arrives
    // percent-encoded.
    expect(await revoke(basic(formComponent("client id"), formComponent("s3cr3t value+100%")))).toBe(200);
    expect(await revoke(basic("plain", "secret"))).toBe(200);
    expect(await revoke(basic("plain", "wrong"))).toBe(401);
    // A malformed percent escape in either credential is an invalid client,
    // not a server error.
    expect(await revoke(basic("plain", "100%zz"))).toBe(401);
    expect(await revoke(basic("plain", "%FF"))).toBe(401);
    expect(await revoke(basic("%zz", "secret"))).toBe(401);
  });
});
