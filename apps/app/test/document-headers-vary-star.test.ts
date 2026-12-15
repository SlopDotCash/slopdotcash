// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { documentHeaders } from "../src/worker/html.ts";

describe("document headers", () => {
  test('A Vary star already varies on the host (spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host")', () => {
    const starred = documentHeaders(new Response("x", { headers: { "cache-control": "public", vary: "*" } }), true);
    expect([starred.get("cache-control"), starred.get("vary")]).toEqual(["public, no-transform", "*"]);
    const plain = documentHeaders(new Response("x", { headers: { vary: "Accept-Encoding" } }), true);
    expect(plain.get("vary")).toBe("Accept-Encoding, Host");
  });
});
