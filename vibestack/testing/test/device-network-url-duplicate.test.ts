import { describe, expect, it } from "vitest";
import { planWebDevice } from "../../device-web.ts";

describe("planWebDevice", () => {
  it("lists each network address once", () => {
    const plan = planWebDevice({
      appDir: "/tmp/app",
      host: "0.0.0.0",
      port: 5173,
      serverUrl: "http://127.0.0.1:5173",
      reused: true,
      lanIps: ["192.168.1.2", "192.168.1.2", "10.0.0.2"],
    });
    expect(plan.networkUrls).toEqual(["http://192.168.1.2:5173", "http://10.0.0.2:5173"]);
  });
});
