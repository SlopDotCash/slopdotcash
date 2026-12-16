import { describe, expect, it } from "vitest";
import { RequestLog } from "../server.ts";

const req = (p: string) => ({
  method: "GET",
  url: new URL(`http://127.0.0.1${p}`),
  pathname: p,
  namespace: "default",
  cookies: {},
  query: {},
  headers: {},
  rawBytes: Buffer.alloc(0),
  rawBody: "",
  body: undefined,
  params: {},
}) as never;

describe("RequestLog capacity", () => {
  it("falls back to the default cap for NaN capacity", () => {
    const log = new RequestLog(Number.NaN);
    for (let i = 0; i < 505; i++) log.record(req(`/${i}`));
    expect(log.size).toBe(500);
    expect(log.list()[0]?.path).toBe("/5");
  });
});
