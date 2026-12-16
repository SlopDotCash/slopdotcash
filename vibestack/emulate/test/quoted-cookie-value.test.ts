import { describe, expect, it } from "vitest";
import { parseCookies } from "../server.ts";

describe("parseCookies", () => {
  it("unwraps a DQUOTE-wrapped cookie value", () => {
    expect(parseCookies('session="abc123"; theme=dark')).toEqual({ session: "abc123", theme: "dark" });
    expect(parseCookies("session=abc123")).toEqual({ session: "abc123" });
  });
});
