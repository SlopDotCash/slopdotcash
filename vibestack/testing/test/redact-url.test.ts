import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { captureExchange } from "../../emulate/verify.ts";
import { writeEvidenceBundle } from "../../qa/evidence.ts";
import {
  assertNoSecrets,
  findSecrets,
  REDACTED,
  redactHeaders,
  redactPayload,
  redactStringSecrets,
  redactUrl,
  SecretLeakError,
} from "../../redact.ts";

describe("redact.ts URL userinfo, nested URL params, and SPA hash-route redaction", () => {
  it("accepts redacted URL userinfo in findSecrets/assertNoSecrets while still flagging partial or raw userinfo", () => {
    const httpUrl = "https://alice:s3cr3tPass@api.example.com/v1/items?address=NYC&token=tok_raw_123";
    const redisUrl = "redis://:redisPass123@cache.internal:6379/0";
    const pgUrl = "postgres://admin:pgSecret99@db.internal:5432/prod";

    const safeHttp = redactUrl(httpUrl);
    const safeRedis = redactUrl(redisUrl);
    const safePg = redactUrl(pgUrl);

    expect(safeHttp).not.toContain("alice");
    expect(safeHttp).not.toContain("s3cr3tPass");
    expect(safeHttp).not.toContain("tok_raw_123");
    expect(safeHttp).toContain("api.example.com/v1/items");
    expect(safeHttp).toContain("address=NYC");
    expect(findSecrets(safeHttp)).toEqual([]);
    expect(() => assertNoSecrets(safeHttp)).not.toThrow();

    expect(safeRedis).not.toContain("redisPass123");
    expect(safeRedis).toContain("cache.internal:6379/0");
    expect(findSecrets(safeRedis)).toEqual([]);
    expect(() => assertNoSecrets(safeRedis)).not.toThrow();

    expect(safePg).not.toContain("admin");
    expect(safePg).not.toContain("pgSecret99");
    expect(safePg).toContain("db.internal:5432/prod");
    expect(findSecrets(safePg)).toEqual([]);
    expect(() => assertNoSecrets(safePg)).not.toThrow();

    // Idempotent across repeated redaction and redactStringSecrets
    expect(redactUrl(safeHttp)).toBe(safeHttp);
    expect(redactStringSecrets(safeHttp)).toBe(safeHttp);

    // Inline URLs in free text keep host/path structure after userinfo redaction
    const inline = redactStringSecrets(`connect to ${pgUrl} now`);
    expect(inline).not.toContain("admin");
    expect(inline).not.toContain("pgSecret99");
    expect(inline).toContain("db.internal:5432/prod");
    expect(findSecrets(inline)).toEqual([]);

    // Payload URL fields and Location headers round-trip cleanly through assertNoSecrets
    const payload = redactPayload({
      url: httpUrl,
      headers: { location: httpUrl },
    });
    expect(findSecrets(payload)).toEqual([]);
    expect(() => assertNoSecrets(payload)).not.toThrow();
    const hdrs = redactHeaders({ location: httpUrl });
    expect(findSecrets(hdrs)).toEqual([]);

    // Partial redaction and second raw URL in the same string MUST still be rejected
    expect(findSecrets("https://%5BREDACTED%5D:realpass@example.com/v1").length).toBeGreaterThan(0);
    expect(findSecrets("https://admin:%5BREDACTED%5D@example.com/v1").length).toBeGreaterThan(0);
    expect(findSecrets("https://[REDACTED]:realpass@example.com/v1").length).toBeGreaterThan(0);
    expect(findSecrets("https://%5BREDACTED%5D:a:b@example.com/v1").length).toBeGreaterThan(0);
    expect(findSecrets("https://::%5BREDACTED%5D@example.com/v1").length).toBeGreaterThan(0);
    expect(
      findSecrets(`${safePg} and https://bob:leakedPass@other.internal:5432/app`).some(
        (m) => m.reason === "url-userinfo",
      ),
    ).toBe(true);
    expect(() => assertNoSecrets("https://%5BREDACTED%5D:realpass@example.com/v1")).toThrow(SecretLeakError);
    expect(
      findSecrets(`https://${REDACTED}:${REDACTED}@h/x/https://bob:rawPass1@y`).some(
        (m) => m.reason === "url-userinfo",
      ),
    ).toBe(true);
    expect(
      findSecrets("https://%5BREDACTED%5D:%5BREDACTED%5D@a,https://bob:rawPass2@b").some(
        (m) => m.reason === "url-userinfo",
      ),
    ).toBe(true);
  });

  it("redacts and detects secrets inside nested URLs within non-secret query parameters", () => {
    const nestedAbsolute =
      "https://auth.example.com/login?next=https%3A%2F%2Fapp.example.com%2Fcb%3Fcode%3DoauthSecret123%26my_custom_token%3Dtok456%26state%3Dok";
    const nestedRelative =
      "https://auth.example.com/login?return_to=%2Foauth%2Fcallback%3Fcode%3DrelSecret789%26state%3Dok";
    const nestedNoSlash =
      "https://auth.example.com/login?next=oauth%2Fcallback%3Faccess_token%3DnoSlashTok123%26state%3Dok";
    const nestedUserinfo =
      "https://auth.example.com/login?next=https%3A%2F%2Fuser%3AnestedPass99%40app.example.com%2Fcb%3Fcode%3DinnerCode88";

    expect(findSecrets(nestedAbsolute).length).toBeGreaterThan(0);
    expect(findSecrets(nestedRelative).length).toBeGreaterThan(0);
    expect(findSecrets(nestedNoSlash).length).toBeGreaterThan(0);
    expect(findSecrets(nestedUserinfo).length).toBeGreaterThan(0);

    const safeAbsolute = redactUrl(nestedAbsolute);
    expect(safeAbsolute).not.toContain("oauthSecret123");
    expect(safeAbsolute).not.toContain("tok456");
    expect(safeAbsolute).toContain("state%3Dok");
    expect(findSecrets(safeAbsolute)).toEqual([]);
    expect(() => assertNoSecrets(safeAbsolute)).not.toThrow();

    const safeRelative = redactUrl(nestedRelative);
    expect(safeRelative).not.toContain("relSecret789");
    expect(safeRelative).toContain("state%3Dok");
    expect(findSecrets(safeRelative)).toEqual([]);

    const safeNoSlash = redactUrl(nestedNoSlash);
    expect(safeNoSlash).not.toContain("noSlashTok123");
    expect(findSecrets(safeNoSlash)).toEqual([]);

    const safeUserinfo = redactUrl(nestedUserinfo);
    expect(safeUserinfo).not.toContain("nestedPass99");
    expect(safeUserinfo).not.toContain("innerCode88");
    expect(findSecrets(safeUserinfo)).toEqual([]);
  });

  it("redacts and detects secrets in SPA hash-router URLs without corrupting the hash route", () => {
    const spaHash = "https://app.example.com/#/callback?code=oauthSecret123&access_token=tok456&state=ok";
    const spaNested =
      "https://app.example.com/#/login?next=https%3A%2F%2Fapp.example.com%2Fcb%3Fcode%3DdeepSecret999&tab=1";
    const hashValueUrl = "https://app.example.com/#next=https%3A%2F%2Fapp.example.com%2Fcb%3Fcode%3DfragNested777&ok=1";

    expect(findSecrets(spaHash).length).toBeGreaterThan(0);
    expect(findSecrets(spaNested).length).toBeGreaterThan(0);
    expect(findSecrets(hashValueUrl).length).toBeGreaterThan(0);

    const safeSpa = redactUrl(spaHash);
    expect(safeSpa).not.toContain("oauthSecret123");
    expect(safeSpa).not.toContain("tok456");
    expect(safeSpa).toBe(`https://app.example.com/#/callback?code=${REDACTED}&access_token=${REDACTED}&state=ok`);
    expect(findSecrets(safeSpa)).toEqual([]);
    expect(() => assertNoSecrets(safeSpa)).not.toThrow();

    const safeSpaNested = redactUrl(spaNested);
    expect(safeSpaNested).not.toContain("deepSecret999");
    expect(safeSpaNested).toContain("#/login?");
    expect(safeSpaNested).toContain("tab=1");
    expect(findSecrets(safeSpaNested)).toEqual([]);

    const safeHashValueUrl = redactUrl(hashValueUrl);
    expect(safeHashValueUrl).not.toContain("fragNested777");
    expect(safeHashValueUrl).toContain("ok=1");
    expect(findSecrets(safeHashValueUrl)).toEqual([]);

    // Plain non-secret hash fragments remain unchanged
    expect(redactUrl("https://app.example.com/docs#section-1")).toBe("https://app.example.com/docs#section-1");
    expect(redactUrl("https://app.example.com/#/search?query")).toBe("https://app.example.com/#/search?query");
    expect(redactUrl("https://app.example.com/cb#access_token=raw1&state=ok")).toBe(
      `https://app.example.com/cb#access_token=${REDACTED}&state=ok`,
    );
  });

  it("preserves protocol-relative scheme while redacting userinfo and query secrets", () => {
    const protoRel = "//user:secretPass@cdn.example.com/asset?token=tok123&v=2";
    const safeProtoRel = redactUrl(protoRel);
    expect(safeProtoRel.startsWith("//")).toBe(true);
    expect(safeProtoRel).not.toContain("user");
    expect(safeProtoRel).not.toContain("secretPass");
    expect(safeProtoRel).not.toContain("tok123");
    expect(safeProtoRel).toContain("cdn.example.com/asset");
    expect(safeProtoRel).toContain("v=2");
    expect(findSecrets(safeProtoRel)).toEqual([]);
  });

  it("redacts and flags no-query protocol-relative URL userinfo in free text and non-URL fields without over-matching", () => {
    const noQuery = "//user:secretPass@cdn.example.com/asset";
    const passOnly = "//:secretPass@cdn.example.com/asset";
    const userOnly = "//user@cdn.example.com/asset";
    const inFreeText = `fetch ${noQuery} now`;
    const quotedInText = `src="${noQuery}"`;
    const malformedPort = "see //user:secretPass@cdn.example.com:99999/asset";

    // Whole string, free text, and non-URL payload field must be flagged by findSecrets
    expect(findSecrets(noQuery).length).toBeGreaterThan(0);
    expect(findSecrets(passOnly).length).toBeGreaterThan(0);
    expect(findSecrets(userOnly).length).toBeGreaterThan(0);
    expect(findSecrets(inFreeText).length).toBeGreaterThan(0);
    expect(findSecrets({ note: noQuery, detail: inFreeText }).length).toBeGreaterThanOrEqual(2);
    expect(findSecrets(malformedPort).length).toBeGreaterThan(0);
    expect(() => assertNoSecrets(inFreeText)).toThrow(SecretLeakError);

    // Partial redaction must still be flagged
    expect(findSecrets("//%5BREDACTED%5D:realpass@cdn.example.com/asset").length).toBeGreaterThan(0);
    expect(findSecrets("see //user:%5BREDACTED%5D@cdn.example.com/asset").length).toBeGreaterThan(0);
    expect(findSecrets("//[REDACTED]:realpass@cdn.example.com/asset").length).toBeGreaterThan(0);

    // redactStringSecrets and redactPayload must scrub credentials while preserving structure
    const safeWhole = redactStringSecrets(noQuery);
    expect(safeWhole.startsWith("//")).toBe(true);
    expect(safeWhole).not.toContain("user");
    expect(safeWhole).not.toContain("secretPass");
    expect(safeWhole).toContain("cdn.example.com/asset");
    expect(redactStringSecrets(safeWhole)).toBe(safeWhole);
    expect(findSecrets(safeWhole)).toEqual([]);
    expect(() => assertNoSecrets(safeWhole)).not.toThrow();

    const safePassOnly = redactStringSecrets(passOnly);
    expect(safePassOnly.startsWith("//")).toBe(true);
    expect(safePassOnly).not.toContain("secretPass");
    expect(safePassOnly).toContain("cdn.example.com/asset");
    expect(findSecrets(safePassOnly)).toEqual([]);

    const safeUserOnly = redactStringSecrets(userOnly);
    expect(safeUserOnly.startsWith("//")).toBe(true);
    expect(safeUserOnly).not.toContain("user");
    expect(safeUserOnly).toContain("cdn.example.com/asset");
    expect(findSecrets(safeUserOnly)).toEqual([]);

    const safeFreeText = redactStringSecrets(inFreeText);
    expect(safeFreeText.startsWith("fetch //")).toBe(true);
    expect(safeFreeText.endsWith(" now")).toBe(true);
    expect(safeFreeText).not.toContain("user");
    expect(safeFreeText).not.toContain("secretPass");
    expect(safeFreeText).toContain("cdn.example.com/asset");
    expect(findSecrets(safeFreeText)).toEqual([]);

    const safeQuoted = redactStringSecrets(quotedInText);
    expect(safeQuoted).not.toContain("secretPass");
    expect(safeQuoted).toContain("cdn.example.com/asset");
    expect(findSecrets(safeQuoted)).toEqual([]);

    const safeMalformed = redactStringSecrets(malformedPort);
    expect(safeMalformed).not.toContain("secretPass");
    expect(findSecrets(safeMalformed)).toEqual([]);

    const safePayload = redactPayload({ note: noQuery, detail: inFreeText, headers: { "x-note": inFreeText } });
    expect(JSON.stringify(safePayload)).not.toContain("secretPass");
    expect(findSecrets(safePayload)).toEqual([]);
    expect(() => assertNoSecrets(safePayload)).not.toThrow();

    // Non-userinfo cases must stay unchanged and produce zero findings
    for (const benign of [
      "see //cdn.example.com/a@b/c",
      "//cdn.example.com/a@b/c",
      "//cdn.example.com/a:b@c/d",
      "// contact a@b.com",
      "x // y@z",
      "x // y:z@w",
      "https://cdn.example.com/a//user:pass@b",
    ]) {
      expect(redactStringSecrets(benign)).toBe(benign);
      expect(findSecrets(benign)).toEqual([]);
    }
  });

  it("collapses unparseable URLs with unredacted userinfo to [REDACTED], dropping host, path and query", () => {
    for (const unparseable of [
      "https://[REDACTED:CREDENTIAL]@host:99999/x?session=abc",
      "//user:pass@host:99999/x?session=abc",
      "see //user:pass@host:99999/x?session=abc",
    ]) {
      const safe = redactStringSecrets(unparseable);
      expect(safe).not.toContain("session=abc");
      expect(safe).not.toContain("host:99999");
      expect(safe).not.toContain("/x");
      expect(safe).not.toContain("pass");
      expect(safe).toContain(REDACTED);
      expect(findSecrets(safe)).toEqual([]);
    }
  });

  it("allows captureExchange and writeEvidenceBundle to succeed on userinfo, nested-param, and SPA hash URLs", async () => {
    const okFetch: typeof fetch = () =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const userinfoCap = await captureExchange({
      url: "https://user:secretPass@api.example.com/v1/items?ok=1",
      fetchImpl: okFetch,
    });
    expect(userinfoCap.request.url).not.toContain("secretPass");
    expect(userinfoCap.request.url).toContain("api.example.com/v1/items");

    const spaCap = await captureExchange({
      url: "https://app.example.com/#/callback?code=oauthSecret123&state=ok",
      fetchImpl: okFetch,
    });
    expect(spaCap.request.url).not.toContain("oauthSecret123");
    expect(spaCap.request.url).toContain("#/callback?");

    const nestedCap = await captureExchange({
      url: "https://auth.example.com/login?next=https%3A%2F%2Fapp.example.com%2Fcb%3Fcode%3Dsecret123",
      fetchImpl: okFetch,
    });
    expect(nestedCap.request.url).not.toContain("secret123");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-redact-url-"));
    try {
      const written = writeEvidenceBundle(tmpDir, "userinfo-story", {
        storyId: "userinfo-story",
        status: "pass",
        timestamp: "2026-12-07T00:00:00.000Z",
        url: "https://user:secretPass@app.local/dashboard#/callback?code=oauthSecret123",
        consoleErrors: [],
        pageErrors: [],
        failedRequests: [],
        overflowFindings: [],
      });
      expect(written.bundle.url).not.toContain("secretPass");
      expect(written.bundle.url).not.toContain("oauthSecret123");
      expect(written.bundle.url).toContain("app.local/dashboard#/callback?");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
