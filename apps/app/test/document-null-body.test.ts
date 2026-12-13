// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { document } from "../src/worker/html.ts";

describe("document null-body statuses", () => {
  test.each([204, 205, 304])("a rewritten page cannot give a %s response a body", async (status) => {
    const response = document(new Response(null, { status }), new Headers(), "<html>rewritten</html>");
    expect(response.status).toBe(status);
    expect(await response.text()).toBe("");
  });

  test("a normal page keeps its rewritten body", async () => {
    const response = document(new Response("original"), new Headers(), "<html>rewritten</html>");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<html>rewritten</html>");
  });
});
