import net from "node:net";
import { describe, expect, it } from "vitest";
import { accepts } from "../../device.ts";

describe("accepts", () => {
  it("an invalid port answers false instead of rejecting", async () => {
    await expect(accepts("127.0.0.1", 99999)).resolves.toBe(false);
    await expect(accepts("127.0.0.1", -1)).resolves.toBe(false);
    await expect(accepts("127.0.0.1", 1.5)).resolves.toBe(false);
  });

  it("a listening port still answers true", async () => {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as net.AddressInfo;
      await expect(accepts("127.0.0.1", port)).resolves.toBe(true);
    } finally {
      server.close();
    }
  });
});
