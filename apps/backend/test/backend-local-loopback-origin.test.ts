// spec/backend/local.md, "A handoff binds one actor, exact loopback origin and environment"
import { describe, expect, it } from "vitest";
import { localFlowId, localFlowOrigin, returnOriginOf } from "../src/local/origin.vibe";

const random = "a".repeat(32);

describe("returnOriginOf", () => {
  it("accepts every loopback host and port the spec allows", () => {
    expect(returnOriginOf("http://[::1]:3000")).toEqual({ host: "[::1]", port: 3000 });
    expect(returnOriginOf("http://localhost:80")).toEqual({ host: "localhost", port: 80 });
    expect(returnOriginOf("http://127.0.0.1:517")).toEqual({ host: "127.0.0.1", port: 517 });
    const ipv6 = returnOriginOf("http://[::1]:3000");
    expect(ipv6 && localFlowOrigin(localFlowId(ipv6, random))).toBe("http://[::1]:3000");
    const low = returnOriginOf("http://localhost:80");
    expect(low && localFlowOrigin(localFlowId(low, random))).toBe("http://localhost:80");
  });

  it("still refuses non-loopback, oversized-port and non-origin text", () => {
    expect(returnOriginOf("https://localhost:3000")).toBeUndefined();
    expect(returnOriginOf("http://slop.cash:3000")).toBeUndefined();
    expect(returnOriginOf("http://localhost:65536")).toBeUndefined();
    expect(returnOriginOf("http://localhost:3000/login")).toBeUndefined();
    expect(returnOriginOf("http://localhost")).toBeUndefined();
  });
});
