// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, it } from "vitest";
import { documentHeaders } from "../src/worker/html.ts";

describe("document headers", () => {
  it("keeps a wildcard vary as the whole vary value", () => {
    const wildcard = documentHeaders(new Response("x", { headers: { vary: "*" } }), true);
    expect(wildcard.get("vary")).toBe("*");
    const listed = documentHeaders(new Response("x", { headers: { vary: "Accept-Encoding, *" } }), true);
    expect(listed.get("vary")).toBe("Accept-Encoding, *");
    const plain = documentHeaders(new Response("x", { headers: { vary: "Accept-Encoding" } }), true);
    expect(plain.get("vary")).toBe("Accept-Encoding, Host");
  });
});
