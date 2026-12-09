import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead origin confinement and error stream cleanup", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("rejects absolute, protocol-relative, and backslash authority paths that escape the configured origin before fetching", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    for (const escapingPath of [
      "https://evil.example/steal.json",
      "//evil.example/steal.json",
      "\\\\evil.example/steal.json",
      "http://slop.cash/downgrade.json",
    ]) {
      await expect(readText("https://slop.cash", escapingPath, 1024)).rejects.toThrow(
        `${escapingPath} escapes origin https://slop.cash`,
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects a redirect that escapes the configured origin without fetching its target", async () => {
    const seenUrls: string[] = [];
    const seenRedirectModes: Array<string | undefined> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seenUrls.push(url);
        seenRedirectModes.push(init?.redirect);
        if (url === "https://slop.cash/data.json") {
          return Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.example/steal.json" } }));
        }
        return Promise.resolve(new Response("cross-origin", { status: 200 }));
      }),
    );
    await expect(readText("https://slop.cash", "/data.json", 1024)).rejects.toThrow(
      "/data.json escapes origin https://slop.cash",
    );
    expect(seenUrls).toEqual(["https://slop.cash/data.json"]);
    expect(seenRedirectModes).toEqual(["manual"]);
  });

  test("follows a redirect that stays on the configured origin", async () => {
    const payload = JSON.stringify({ ok: true });
    const seenUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seenUrls.push(url);
        if (url === "https://slop.cash/old.json") {
          return Promise.resolve(new Response(null, { status: 302, headers: { location: "/new.json" } }));
        }
        return Promise.resolve(new Response(payload, { status: 200 }));
      }),
    );
    await expect(readText("https://slop.cash", "/old.json", 1024)).resolves.toBe(payload);
    expect(seenUrls).toEqual(["https://slop.cash/old.json", "https://slop.cash/new.json"]);
  });

  test("cancels unread response bodies before throwing on non-2xx responses", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          controller.enqueue(new Uint8Array(16).fill(65));
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 503 }))));
    await expect(readText("https://slop.cash", "/err.json", 1024)).rejects.toThrow("/err.json answered 503");
    expect(cancelled).toBe(true);
  });

  test("fetches relative paths with query strings on the configured origin", async () => {
    const payload = JSON.stringify({ ok: true });
    const seenUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        if (typeof input === "string") seenUrls.push(input);
        else if (input instanceof URL) seenUrls.push(input.href);
        else seenUrls.push(input.url);
        return Promise.resolve(new Response(payload, { status: 200 }));
      }),
    );
    await expect(readText("https://slop.cash", "/data/points/0.ndjson?snapshot=1", 1024)).resolves.toBe(payload);
    expect(seenUrls).toEqual(["https://slop.cash/data/points/0.ndjson?snapshot=1"]);
  });
});
