import http from "node:http";
import { describe, expect, test } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

interface Probe {
  readonly origin: string;
  readonly hits: readonly string[];
  readonly close: () => Promise<void>;
}

async function startProbe(): Promise<Probe> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.url ?? ""} auth=${req.headers.authorization ?? "-"}`);
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    if (req.url === "/old.json") {
      res.writeHead(302, { location: `http://user:pass@127.0.0.1:${String(port)}/new.json` });
      res.end();
    } else if (req.url === "/plain-old.json") {
      res.writeHead(302, { location: "/new.json" });
      res.end();
    } else {
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
    }
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    hits,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

describe("publicRead credential URLs", () => {
  test("refuses a same-origin redirect that embeds credentials instead of authenticating", async () => {
    const probe = await startProbe();
    try {
      let message = "";
      try {
        await readText(probe.origin, "/old.json", 1024);
      } catch (error: unknown) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toBe("/old.json carries credentials in its URL");
      expect(probe.hits).toEqual(["/old.json auth=-"]);
    } finally {
      await probe.close();
    }
  });

  test("still follows a plain same-origin redirect without credentials", async () => {
    const probe = await startProbe();
    try {
      expect(await readText(probe.origin, "/plain-old.json", 1024)).toBe('{"ok":true}');
      expect(probe.hits).toEqual(["/plain-old.json auth=-", "/new.json auth=-"]);
    } finally {
      await probe.close();
    }
  });
});
