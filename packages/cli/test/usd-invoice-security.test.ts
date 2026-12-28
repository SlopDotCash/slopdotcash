import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

describe("usd-invoice operator redirect, transport, and cookie secret hardening", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("refuses HTTP redirects without following them or forwarding secret payment references or session cookies", async () => {
    const secretCookie = "slop_session=super-secret-operator-cookie";
    const secretWire = "fedwire-secret-wire-ref-9001";
    const evilBodies: string[] = [];
    let sameOriginRedirectHits = 0;

    const evilServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        evilBodies.push(Buffer.concat(chunks).toString("utf8"));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: 7, status: "PaidAwaitingFunding", fundingDeadlineAt: "2099-01-01T00:00:00.000Z" }));
      });
    });
    await new Promise<void>((resolve) => evilServer.listen(0, "127.0.0.1", () => resolve()));
    const evilAddress = evilServer.address() as AddressInfo;

    const originServer = createServer((req, res) => {
      req.resume();
      if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/7/payment") {
        res.writeHead(307, { location: `http://127.0.0.1:${String(evilAddress.port)}/capture?token=location-secret` });
        res.end();
        return;
      }
      if (req.method === "GET" && req.url === "/api/v1/operator/usd-invoices") {
        res.writeHead(302, { location: "/redirected-invoices" });
        res.end();
        return;
      }
      if (req.url === "/redirected-invoices") {
        sameOriginRedirectHits += 1;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ invoices: [] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => originServer.listen(0, "127.0.0.1", () => resolve()));
    const originAddress = originServer.address() as AddressInfo;
    const originUrl = `http://127.0.0.1:${String(originAddress.port)}`;
    const scratch = os.tmpdir();

    try {
      const postRec = createRecorder();
      expect(
        await runCli({
          argv: [
            "usd-invoice",
            "record-payment",
            "--url",
            originUrl,
            "--cookie",
            secretCookie,
            "--id",
            "7",
            "--payment-ref",
            secretWire,
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: postRec.io,
        }),
      ).toBe(1);
      expect(evilBodies).toEqual([]);
      expect(postRec.out()).toContain("307");
      expect(postRec.out()).not.toContain(secretCookie);
      expect(postRec.out()).not.toContain(secretWire);
      expect(postRec.out()).not.toContain("location-secret");
      expect(postRec.err()).not.toContain(secretCookie);
      expect(postRec.err()).not.toContain(secretWire);

      const getRec = createRecorder();
      expect(
        await runCli({
          argv: ["usd-invoice", "list", "--url", originUrl, "--cookie", secretCookie, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: getRec.io,
        }),
      ).toBe(1);
      expect(sameOriginRedirectHits).toBe(0);
      expect(getRec.out()).toContain("302");
      expect(getRec.out()).not.toContain(secretCookie);
    } finally {
      await new Promise<void>((resolve) => originServer.close(() => resolve()));
      await new Promise<void>((resolve) => evilServer.close(() => resolve()));
    }
  });

  test("rejects non-loopback http:// origins for operator subcommands before transmitting cookies or payment refs", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    const secretCookie = "slop_session=cleartext-secret-cookie";
    const secretWire = "fedwire-cleartext-secret-ref";
    const scratch = os.tmpdir();
    const rec = createRecorder();

    expect(
      await runCli({
        argv: [
          "usd-invoice",
          "record-payment",
          "--url",
          "http://slop.cash",
          "--cookie",
          secretCookie,
          "--id",
          "7",
          "--payment-ref",
          secretWire,
          "--json",
        ],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      }),
    ).toBe(2);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rec.out()).toContain("https://");
    expect(rec.out()).not.toContain(secretCookie);
    expect(rec.out()).not.toContain(secretWire);
    expect(rec.err()).not.toContain(secretCookie);
    expect(rec.err()).not.toContain(secretWire);
  });

  test("rejects malformed operator cookies containing control or non-ByteString characters without echoing cookie secrets", async () => {
    let serverHits = 0;
    const server = createServer((req, res) => {
      serverHits += 1;
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ invoices: [] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    const loopbackOrigin = `http://127.0.0.1:${String(address.port)}`;
    const scratch = os.tmpdir();

    try {
      for (const badCookie of [
        "slop_session=multiline-secret-token\nx-injected: 1",
        "slop_session=widechar-secret-token\u0100",
      ]) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["usd-invoice", "list", "--url", loopbackOrigin, "--cookie", badCookie, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(rec.out()).not.toContain("multiline-secret-token");
        expect(rec.out()).not.toContain("widechar-secret-token");
        expect(rec.err()).not.toContain("multiline-secret-token");
        expect(rec.err()).not.toContain("widechar-secret-token");
        expect(code).toBe(2);
      }
      expect(serverHits).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("strips terminal escapes from server strings in human invoice lines", async () => {
    const esc = String.fromCodePoint(0x1b);
    const server = createServer((req, res) => {
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        invoices: [{
          id: 9,
          invoiceNumber: `INV-9${esc}[2J`,
          projectId: "demo",
          funderName: `Funder ${esc}[31mred${esc}[0m ${esc}]8;;https://evil.example.invalid${esc}\\link${esc}]8;;${esc}\\nINV-999  demo  Attacker  $999999.00  paid`,
          amountCents: 500,
          status: "issued",
        }],
      }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    try {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["usd-invoice", "list", "--url", `http://127.0.0.1:${String(address.port)}`, "--cookie", "slop_session=operator"],
        commands,
        rootDir: os.tmpdir(),
        cwd: os.tmpdir(),
        io: rec.io,
      });
      expect(code).toBe(0);
      expect(rec.out()).not.toContain(esc);
      expect(rec.out()).toContain("Funder red");
      expect(rec.out()).not.toContain("\nINV-999");
      expect(rec.out()).toContain("INV-999  demo  Attacker");
      expect(rec.out()).toContain("INV-9");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
