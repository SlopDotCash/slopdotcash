import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { readJson } from "../src/commands/publicRead.ts";

describe("publicRead fragment path", () => {
  test("refuses a pathname carrying a fragment instead of fetching the path without it", async () => {
    const hits: string[] = [];
    const server: Server = createServer((req, res) => {
      hits.push(req.url ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        resolve();
      });
    });
    try {
      const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
      let message = "";
      try {
        await readJson(origin, "/data.json#section");
      } catch (error: unknown) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain("fragment");
      expect(hits).toEqual([]);
      expect(await readJson(origin, "/data.json")).toEqual({ ok: true });
      expect(hits).toEqual(["/data.json"]);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    }
  });
});
