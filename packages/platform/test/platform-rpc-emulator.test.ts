import { afterEach, describe, expect, it } from "vitest";
import { Request } from "miniflare";
import { cloudflareApi } from "../src/testing/cloudflare.ts";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

describe("createRpcEmulator eth_getCode", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('returns 0x for an unseeded address and the seeded code for a seeded address (spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event")', async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const rpc = async (method: string, params: readonly unknown[]) => {
      const res = await fetch(`${origin}/evm/base`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return (await res.json()) as { readonly result?: unknown };
    };

    const unseeded = await rpc("eth_getCode", ["0x0000000000000000000000000000000000000001", "latest"]);
    expect(unseeded.result).toBe("0x");

    const seedRes = await fetch(`${origin}/__control/seed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        family: "evm",
        key: "base",
        codes: { "0x00000000000000000000000000000000000000aa": "0x600060005260206000f3" },
      }),
    });
    expect(seedRes.status).toBe(200);
    const seeded = await rpc("eth_getCode", ["0x00000000000000000000000000000000000000aa", "latest"]);
    expect(seeded.result).toBe("0x600060005260206000f3");
  });
});

describe("cloudflareApi deployments (spec/operations/release.md, \"Workers publish before the static site, each only when its own release variable is enabled\")", () => {
  it("refuses percentages outside 0-100 and a version named twice, even when they total 100", async () => {
    const api = cloudflareApi();
    const headers = { authorization: "Bearer test" };
    const boundary = "slop-test-boundary";
    const form = `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n{"bindings":[]}\r\n--${boundary}\r\nContent-Disposition: form-data; name="worker.js"; filename="worker.js"\r\nContent-Type: application/javascript\r\n\r\nexport default {};\r\n--${boundary}--\r\n`;
    const uploaded = await api.handler(new Request("https://api.cloudflare.com/client/v4/accounts/account-test/workers/scripts/app/versions", { method: "POST", headers: { ...headers, "content-type": `multipart/form-data; boundary=${boundary}` }, body: form }));
    const versionId = ((await uploaded.json()) as { result: { id: string } }).result.id;
    const deploy = (versions: ReadonlyArray<{ version_id: string; percentage: number }>) =>
      api.handler(new Request("https://api.cloudflare.com/client/v4/accounts/account-test/workers/scripts/app/deployments", {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ versions }),
      }));
    expect((await deploy([{ version_id: versionId, percentage: 150 }, { version_id: versionId, percentage: -50 }])).status).toBe(400);
    expect((await deploy([{ version_id: versionId, percentage: 100 }])).status).toBe(200);
  });
});
