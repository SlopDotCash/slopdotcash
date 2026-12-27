// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { documentHeaders } from "../src/worker/html.ts";

describe("document headers vary star", () => {
  test.each([
    ["*", "*"],
    ["Accept-Encoding, *", "Accept-Encoding, *"],
    ["Host", "Host"],
    ["Accept-Encoding", "Accept-Encoding, Host"],
    ["", "Host"],
  ])("a Vary of %s stays a valid field value as %s", (vary, expected) => {
    const headers = documentHeaders(new Response("x", { headers: vary === "" ? {} : { vary } }), true);
    expect(headers.get("vary")).toBe(expected);
  });
});
