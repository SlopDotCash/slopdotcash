import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { refuseMainnet } from "../src/testing/chains.ts";
describe("mainnet chain id", () => {
  it("a local anvil reporting a mainnet chain id is refused", async () => {
    let chainId = "0x1";
    const server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => {
        const method = (JSON.parse(body) as { method: string }).method;
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: method === "eth_chainId" ? chainId : "anvil/1.0" }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address() as { port: number };
      const url = `http://127.0.0.1:${address.port}`;
      await expect(refuseMainnet({ url, family: "evm" })).rejects.toThrow(/mainnet chain id/);
      chainId = "0x7a69";
      await expect(refuseMainnet({ url, family: "evm" })).resolves.toMatchObject({ family: "evm", chainId: 31337n });
    } finally {
      server.close();
    }
  });
});
