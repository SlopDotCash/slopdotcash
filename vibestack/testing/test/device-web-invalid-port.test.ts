import { describe, expect, it } from "vitest";
import { planWebDevice } from "../../device-web.ts";

const base = { appDir: "/tmp", host: "127.0.0.1", lanIps: [] as const };

describe("planWebDevice", () => {
  it("rejects a non-http server url", () => {
    expect(() => planWebDevice({ ...base, serverUrl: "ftp://127.0.0.1:21" })).toThrow(/http/);
  });
  it("rejects invalid ports", () => {
    for (const port of [0, -1, 65536, 1.5, Number.NaN]) {
      expect(() => planWebDevice({ ...base, serverUrl: "http://127.0.0.1:5173", port })).toThrow(/port/);
    }
  });
  it("still plans a valid https server", () => {
    expect(planWebDevice({ ...base, serverUrl: "https://127.0.0.1:8443" }).port).toBe(8443);
  });
});
