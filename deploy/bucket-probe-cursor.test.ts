import { describe, expect, it } from "vitest";
// @ts-expect-error bucket-probe.mjs ships without type declarations
import probe from "./bucket-probe.mjs";

interface Probe {
  fetch(request: Request, env: unknown): Promise<Response>;
}

const worker = probe as Probe;

describe("bucket probe list pagination", () => {
  it("refuses a list cursor that repeats instead of listing forever", async () => {
    let calls = 0;
    const env = {
      BUCKET: {
        list: async () => {
          calls += 1;
          return { objects: [{ key: "a" }], truncated: true, cursor: "same" };
        },
      },
    };
    const response = await worker.fetch(new Request("https://probe.test/list"), env);
    expect(response.status).toBe(502);
    expect(calls).toBe(2);
  });

  it("refuses a truncated page with no cursor instead of a partial listing", async () => {
    const env = { BUCKET: { list: async () => ({ objects: [{ key: "a" }], truncated: true }) } };
    const response = await worker.fetch(new Request("https://probe.test/list"), env);
    expect(response.status).toBe(502);
  });

  it("still lists across advancing cursors", async () => {
    const pages = [
      { objects: [{ key: "a" }], truncated: true, cursor: "next" },
      { objects: [{ key: "b" }], truncated: false },
    ];
    const env = { BUCKET: { list: async () => pages.shift() } };
    const response = await worker.fetch(new Request("https://probe.test/list"), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ keys: ["a", "b"] });
  });
});
