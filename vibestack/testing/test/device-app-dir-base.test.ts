import http from "node:http";
import { afterAll, describe, expect, it } from "vitest";
import { appDirAt } from "../../device.ts";

const seen: string[] = [];
const server = http.createServer((req, res) => {
  seen.push(req.url ?? "");
  res.end(req.url === "/app/__vibestack/app-dir" ? "/srv/app" : "wrong");
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as { port: number };
afterAll(() => server.close());

describe("appDirAt under a base path", () => {
  it("asks under the base whether or not it ends in a slash", async () => {
    await expect(appDirAt(`http://127.0.0.1:${port}/app`)).resolves.toBe("/srv/app");
    await expect(appDirAt(`http://127.0.0.1:${port}/app/`)).resolves.toBe("/srv/app");
    expect(seen).toEqual(["/app/__vibestack/app-dir", "/app/__vibestack/app-dir"]);
  });
});
