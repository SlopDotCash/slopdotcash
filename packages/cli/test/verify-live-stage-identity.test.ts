import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

function stubLiveFetch(fetched: string[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      fetched.push(url);
      const parsed = new URL(url);
      const headers = { "x-content-type-options": "nosniff", "cache-control": "no-store" };
      if (parsed.pathname === "/v1/oauth/authorize") {
        return Promise.resolve(
          new Response(JSON.stringify({ error: "invalid_request" }), { status: 400, headers }),
        );
      }
      if (parsed.pathname === "/api/v1/project-session") {
        return Promise.resolve(new Response(JSON.stringify({ session: null }), { status: 200, headers }));
      }
      return Promise.resolve(new Response("ok", { status: 200, headers }));
    }),
  );
}

describe("verify-live stage identity default", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("keeps the stage identity probe when --url names the stage site origin", async () => {
    const fetched: string[] = [];
    stubLiveFetch(fetched);
    const recorder = createRecorder();
    const code = await runCli({
      argv: ["verify-live", "--stage", "staging", "--url", "https://staging.slop.cash", "--json"],
      commands,
      rootDir: process.cwd(),
      cwd: process.cwd(),
      io: recorder.io,
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(recorder.out()) as {
      readonly ok: boolean;
      readonly data?: { readonly identityUrl?: string };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.data?.identityUrl).toBe("https://identity-staging.slop.cash");
    expect(fetched.some((url) => url.startsWith("https://identity-staging.slop.cash/"))).toBe(true);
  });

  test("keeps the stage identity probe for equivalent spellings of the stage site origin", async () => {
    for (const url of [
      "https://staging.slop.cash/",
      "https://STAGING.SLOP.CASH",
      "https://staging.slop.cash:443",
    ]) {
      const fetched: string[] = [];
      stubLiveFetch(fetched);
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["verify-live", "--stage", "staging", "--url", url, "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: recorder.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly data?: { readonly identityUrl?: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.identityUrl).toBe("https://identity-staging.slop.cash");
      expect(fetched.some((fetchedUrl) => fetchedUrl.startsWith("https://identity-staging.slop.cash/"))).toBe(true);
    }
  });

  test("still drops the stage identity probe for a custom --url", async () => {
    const fetched: string[] = [];
    stubLiveFetch(fetched);
    const recorder = createRecorder();
    const code = await runCli({
      argv: ["verify-live", "--stage", "staging", "--url", "https://preview.example.com", "--json"],
      commands,
      rootDir: process.cwd(),
      cwd: process.cwd(),
      io: recorder.io,
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(recorder.out()) as {
      readonly ok: boolean;
      readonly data?: { readonly identityUrl?: string };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.data?.identityUrl).toBeUndefined();
    expect(fetched.some((url) => url.includes("identity"))).toBe(false);
  });
});
