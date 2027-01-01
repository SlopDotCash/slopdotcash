import { afterEach, describe, expect, it, vi } from "vitest";
import { warmServedPage } from "../../explore.ts";

const MIB = 1024 * 1024;

/** A chunked body that counts how many chunks were actually pulled. */
function chunked(chunks: Uint8Array[]): { body: ReadableStream<Uint8Array>; pulls: () => number; cancelled: () => boolean } {
  let index = 0;
  let wasCancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[index]);
      index += 1;
    },
    cancel() {
      wasCancelled = true;
    },
  });
  return { body, pulls: () => index, cancelled: () => wasCancelled };
}

const filler = (count: number) => Array.from({ length: count }, () => new Uint8Array(MIB).fill(97));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("warmServedPage bounded reads", () => {
  it("stops reading an oversize page instead of buffering it whole, and warms no script from it", async () => {
    const page = chunked(filler(10));
    const fetchMock = vi.fn(async () => ({ body: page.body }));
    vi.stubGlobal("fetch", fetchMock);
    // On develop this reads response.text() whole: every chunk is pulled.
    await warmServedPage("http://127.0.0.1:5173/", new Promise(() => undefined), 60_000);
    expect(page.cancelled()).toBe(true);
    expect(page.pulls()).toBeLessThanOrEqual(6);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops draining an oversize script instead of buffering it whole", async () => {
    const html = new TextEncoder().encode('<script src="/app.js"></script>');
    const script = chunked(filler(24));
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/app.js") ? { body: script.body } : { body: chunked([html]).body },
    );
    vi.stubGlobal("fetch", fetchMock);
    await warmServedPage("http://127.0.0.1:5173/", new Promise(() => undefined), 60_000);
    expect(script.cancelled()).toBe(true);
    expect(script.pulls()).toBeLessThanOrEqual(18);
  });

  it("still warms a normal page and its same-origin script", async () => {
    const html = new TextEncoder().encode('<script src="/app.js"></script><script src="https://evil.test/x.js"></script>');
    const script = chunked([new TextEncoder().encode("console.log(1)")]);
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return url.endsWith("/app.js") ? { body: script.body } : { body: chunked([html]).body };
    });
    await warmServedPage("http://127.0.0.1:5173/", new Promise(() => undefined), 60_000);
    expect(urls).toEqual(["http://127.0.0.1:5173/", "http://127.0.0.1:5173/app.js"]);
    expect(script.pulls()).toBe(1);
    expect(script.cancelled()).toBe(false);
  });
});
