// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { document } from "../src/worker/html.ts";

describe("document answer", () => {
  test.each([204, 205, 304])("a %s document answer is returned without a body (spec/frontend/presentation.md, \"The wordmark and footer domain follow the serving host\")", async (status) => {
    const answer = document(new Response(null, { status }), new Headers(), "<p>rewritten</p>");
    expect(answer.status).toBe(status);
    expect(answer.body).toBeNull();
    await expect(answer.text()).resolves.toBe("");
  });

  test("an ordinary document answer still carries its rewritten html (spec/frontend/presentation.md, \"The wordmark and footer domain follow the serving host\")", async () => {
    const answer = document(new Response("<p>before</p>", { status: 200 }), new Headers(), "<p>rewritten</p>");
    expect(answer.status).toBe(200);
    await expect(answer.text()).resolves.toBe("<p>rewritten</p>");
  });
});
