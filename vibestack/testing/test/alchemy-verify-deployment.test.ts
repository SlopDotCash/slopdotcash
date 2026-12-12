import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { DeploymentVerificationError, verifyDeploymentEndpoints } from "../../alchemy.ts";

const activeServers: http.Server[] = [];

async function startServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ readonly origin: string; readonly server: http.Server }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  activeServers.push(server);
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${String(port)}`, server };
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

describe("verifyDeploymentEndpoints origin confinement and probe validation", () => {
  it("refuses multi-slash, protocol-relative, backslash, and off-origin endpoint paths without issuing requests", async () => {
    let attackerHits = 0;
    const attacker = await startServer((_req, res) => {
      attackerHits += 1;
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("attacker-ok");
    });
    const attackerHostPort = new URL(attacker.origin).host;

    const seenFetchUrls: string[] = [];
    const receipt = await verifyDeploymentEndpoints(
      "https://slop.cash/sub",
      [
        { path: `///${attackerHostPort}/p` },
        { path: `//${attackerHostPort}/p` },
        { path: `/\\${attackerHostPort}/p` },
        { path: `${attacker.origin}/health` },
        { path: "http://slop.cash/sub/health" },
        { path: "///slop.cash/sub/health" },
      ],
      {
        maxAttempts: 3,
        initialDelayMs: 0,
        throwOnFailure: false,
        fetch: (input) => {
          seenFetchUrls.push(String(input));
          return Promise.resolve(new Response("ok", { status: 200 }));
        },
      },
    );

    expect(receipt.ok).toBe(false);
    expect(seenFetchUrls).toEqual([]);
    expect(attackerHits).toBe(0);
    for (const probe of receipt.probes) {
      expect(probe.ok).toBe(false);
      expect(probe.error).toMatch(/escapes base origin/i);
    }

    const allowedReceipt = await verifyDeploymentEndpoints(
      "https://slop.cash/sub",
      [
        { path: "/v1:authorize" },
        { path: "https://slop.cash/sub/health" },
      ],
      {
        maxAttempts: 1,
        fetch: (input) => {
          seenFetchUrls.push(String(input));
          return Promise.resolve(new Response("ok", { status: 200 }));
        },
      },
    );
    expect(allowedReceipt.ok).toBe(true);
    expect(seenFetchUrls).toEqual([
      "https://slop.cash/sub/v1:authorize",
      "https://slop.cash/sub/health",
    ]);

    await expect(
      verifyDeploymentEndpoints(
        "http://slop.cash",
        [{ path: `///${attackerHostPort}/p` }],
        { maxAttempts: 1 },
      ),
    ).rejects.toThrow(DeploymentVerificationError);
    expect(attackerHits).toBe(0);
  });

  it("refuses off-origin HTTP redirects without fetching the cross-origin target while keeping manual redirect checks", async () => {
    let attackerHits = 0;
    const attacker = await startServer((_req, res) => {
      attackerHits += 1;
      res.writeHead(200, { "content-type": "application/json", "x-commit-sha": "abcdef1234567" });
      res.end(JSON.stringify({ ok: true }));
    });
    const attackerHost = new URL(attacker.origin).host;

    const target = await startServer((req, res) => {
      if (req.url === "/off-origin-abs") {
        res.writeHead(302, { location: `${attacker.origin}/fake-health` });
        res.end();
        return;
      }
      if (req.url === "/off-origin-rel") {
        res.writeHead(301, { location: `//${attackerHost}/fake-health` });
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
    });

    const receipt = await verifyDeploymentEndpoints(
      target.origin,
      [
        { path: "/off-origin-abs", expectedStatus: 200 },
        { path: "/off-origin-rel", expectedStatus: 200 },
      ],
      { maxAttempts: 2, initialDelayMs: 0, throwOnFailure: false },
    );

    expect(receipt.ok).toBe(false);
    expect(attackerHits).toBe(0);
    expect(receipt.probes[0]?.ok).toBe(false);
    expect(receipt.probes[0]?.attempts).toBe(1);
    expect(receipt.probes[0]?.error).toMatch(/escapes base origin/i);
    expect(receipt.probes[1]?.ok).toBe(false);
    expect(receipt.probes[1]?.attempts).toBe(1);
    expect(receipt.probes[1]?.error).toMatch(/escapes base origin/i);

    const manualReceipt = await verifyDeploymentEndpoints(
      target.origin,
      [
        {
          path: "/off-origin-abs",
          redirect: "manual",
          expectedStatus: 302,
          expectedHeaders: { location: `${attacker.origin}/fake-health` },
        },
      ],
      { maxAttempts: 1 },
    );
    expect(manualReceipt.ok).toBe(true);
    expect(attackerHits).toBe(0);
  });

  it("matches a shared global expected-header regex on every endpoint", async () => {
    const site = await startServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain", "x-mode": "live" });
      res.end("ok");
    });
    const expected = /live/g;
    const receipt = await verifyDeploymentEndpoints(
      site.origin,
      [
        { path: "/one", expectedHeaders: { "x-mode": expected } },
        { path: "/two", expectedHeaders: { "x-mode": expected } },
      ],
      { maxAttempts: 1, initialDelayMs: 0, throwOnFailure: false },
    );
    expect(receipt.ok).toBe(true);
  });

  it("follows same-origin redirects across GET and POST 303/307 and bounds redirect loops", async () => {
    const seenRequests: string[] = [];
    const site = await startServer((req, res) => {
      let rawBody = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        rawBody += chunk;
      });
      req.on("end", () => {
        seenRequests.push(`${req.method ?? "?"} ${req.url ?? "?"}:${rawBody}`);
        if (req.url === "/legacy") {
          res.writeHead(302, { location: "/current" });
          res.end();
          return;
        }
        if (req.url === "/current") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (req.url === "/submit-303") {
          res.writeHead(303, { location: "/submitted" });
          res.end();
          return;
        }
        if (req.url === "/submitted") {
          res.writeHead(200, { "content-type": "text/plain" });
          res.end(`method=${req.method ?? ""};len=${String(rawBody.length)}`);
          return;
        }
        if (req.url === "/submit-307") {
          res.writeHead(307, { location: "/echo-post" });
          res.end();
          return;
        }
        if (req.url === "/echo-post") {
          res.writeHead(200, { "content-type": "text/plain" });
          res.end(`method=${req.method ?? ""};body=${rawBody}`);
          return;
        }
        if (req.url === "/loop") {
          res.writeHead(302, { location: "/loop" });
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });

    const okReceipt = await verifyDeploymentEndpoints(
      site.origin,
      [
        {
          path: "/legacy",
          expectedStatus: 200,
          expectJson: (v) => typeof v === "object" && v !== null && (v as { ok?: boolean }).ok === true,
        },
        {
          path: "/submit-303",
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "create" }),
          expectedStatus: 200,
          bodyIncludes: ["method=GET;len=0"],
        },
        {
          path: "/submit-307",
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "payload-307",
          expectedStatus: 200,
          bodyIncludes: ["method=POST;body=payload-307"],
        },
      ],
      { maxAttempts: 1 },
    );
    expect(okReceipt.ok).toBe(true);
    expect(seenRequests).toContain("GET /current:");

    const loopReceipt = await verifyDeploymentEndpoints(
      site.origin,
      [{ path: "/loop", expectedStatus: 200 }],
      { maxAttempts: 3, initialDelayMs: 0, throwOnFailure: false },
    );
    expect(loopReceipt.ok).toBe(false);
    expect(loopReceipt.probes[0]?.attempts).toBe(1);
    expect(loopReceipt.probes[0]?.error).toMatch(/maximum redirects/i);
  });

  it("matches commit SHAs case-insensitively and rejects sub-7-character expected SHA prefixes", async () => {
    const upperReceipt = await verifyDeploymentEndpoints(
      "https://preview.slop.cash",
      [{ path: "/health", expectedCommitSha: "abcdef1234567" }],
      {
        maxAttempts: 1,
        throwOnFailure: false,
        fetch: () =>
          Promise.resolve(
            new Response("ok", {
              status: 200,
              headers: { "x-commit-sha": "ABCDEF1" },
            }),
          ),
      },
    );
    expect(upperReceipt.ok).toBe(true);

    const shortPrefixReceipt = await verifyDeploymentEndpoints(
      "https://preview.slop.cash",
      [{ path: "/health", expectedCommitSha: "a" }],
      {
        maxAttempts: 1,
        throwOnFailure: false,
        fetch: () =>
          Promise.resolve(
            new Response("ok", {
              status: 200,
              headers: { "x-commit-sha": "a999999999999" },
            }),
          ),
      },
    );
    expect(shortPrefixReceipt.ok).toBe(false);
    expect(shortPrefixReceipt.probes[0]?.error).toMatch(/expected commit SHA "a"/);
  });

  it("validates HEAD probes with application/json content-type and x-commit-sha without parsing an empty body", async () => {
    const site = await startServer((req, res) => {
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "x-commit-sha": "abcdef1234567890",
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });

    const receipt = await verifyDeploymentEndpoints(
      site.origin,
      [{ path: "/health", method: "HEAD", expectedStatus: 200, expectedCommitSha: "abcdef1" }],
      { maxAttempts: 1, throwOnFailure: false },
    );
    expect(receipt.ok).toBe(true);
  });
});

describe("verifyDeploymentEndpoints non-finite options", () => {
  it("probes with the default attempt bound when maxAttempts is not finite", async () => {
    let calls = 0;
    const receipt = await verifyDeploymentEndpoints("https://preview.example.com", [{ path: "/health" }], {
      maxAttempts: Number.NaN,
      throwOnFailure: false,
      fetch: () => {
        calls += 1;
        return Promise.resolve(new Response("ok", { status: 200 }));
      },
    });
    expect(receipt.ok).toBe(true);
    expect(receipt.probes[0]?.attempts).toBe(1);
    expect(calls).toBe(1);

    let failingCalls = 0;
    const failing = await verifyDeploymentEndpoints("https://preview.example.com", [{ path: "/health" }], {
      maxAttempts: Number.POSITIVE_INFINITY,
      initialDelayMs: Number.NaN,
      throwOnFailure: false,
      sleep: () => Promise.resolve(),
      fetch: () => {
        failingCalls += 1;
        return Promise.resolve(new Response("no", { status: 503 }));
      },
    });
    expect(failing.ok).toBe(false);
    expect(failing.probes[0]?.attempts).toBe(6);
    expect(failingCalls).toBe(6);
  });
});
