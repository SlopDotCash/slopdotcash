import { describe, expect, it } from "vitest";
import { forward } from "../src/local/dev/workers.ts";
describe("forward reset content", () => {
  it("forwarding a reset-content answer does not throw", async () => {
    const mf = {
      dispatchFetch: async () => ({
        status: 205,
        statusText: "Reset Content",
        headers: new Headers(),
        arrayBuffer: async () => new TextEncoder().encode("ignored").buffer,
      }),
    };
    const answer = await forward(mf as never, new Request("http://127.0.0.1/"));
    expect(answer.status).toBe(205);
    expect(await answer.text()).toBe("");
  });
});
