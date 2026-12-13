import os from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lanAddresses } from "../../device.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("lanAddresses", () => {
  it("lists an address shared by two interfaces once, Wi-Fi first", () => {
    const entry = (address: string) => ({ address, netmask: "255.255.255.0", family: "IPv4" as const, mac: "00:00:00:00:00:00", internal: false, cidr: `${address}/24` });
    vi.spyOn(os, "networkInterfaces").mockReturnValue({
      en0: [entry("192.168.1.5")],
      bridge0: [entry("192.168.1.5"), entry("10.0.0.2")],
    } as ReturnType<typeof os.networkInterfaces>);
    expect(lanAddresses()).toEqual(["192.168.1.5", "10.0.0.2"]);
  });
});
