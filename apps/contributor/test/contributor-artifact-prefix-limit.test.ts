// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { createHash } from "node:crypto";
import { Effect, Layer, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { outboundVia } from "@repo/platform/http";
import { documentReadLimitBytes, readLimit } from "../src/artifacts/limits.ts";
import { incompleteDocumentDetail } from "../src/artifacts/media.ts";
import { type Fetched, type Target, fetchArtifact } from "../src/artifacts/transport.vibe";
import { compressedPixels, png, pngChunk } from "./fixtures/artifacts/media.ts";
import { artifactNetwork, ranged } from "./fixtures/artifacts/network.ts";

const encoder = new TextEncoder();
const imageReadLimitBytes = readLimit(false, false);

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function exactSizePng(targetBytes: number): Uint8Array {
  const idat = pngChunk("IDAT", compressedPixels.subarray(0, 4096));
  const base = png([idat]);
  const padPayloadLength = targetBytes - base.length - 12;
  if (padPayloadLength < 8) {
    throw new RangeError(`targetBytes ${targetBytes} is too small for base PNG ${base.length}`);
  }
  const keyword = encoder.encode("Comment\0");
  const payload = new Uint8Array(padPayloadLength);
  payload.set(keyword);
  payload.fill(65, keyword.length);
  const built = png([idat, pngChunk("tEXt", payload)]);
  if (built.length !== targetBytes) {
    throw new Error(`Expected exact PNG size ${targetBytes}, got ${built.length}`);
  }
  return built;
}

function exactSizeLog(targetBytes: number): Uint8Array {
  const lines: string[] = [];
  let length = 0;
  let index = 0;
  while (length < targetBytes) {
    const line = `2026-12-07T23:00:00.000Z INFO GET /api/v1/projects?page=${index} HTTP/1.1 200 12ms req=${index.toString(16)}\n`;
    lines.push(line);
    length += line.length;
    index += 1;
  }
  const joined = encoder.encode(lines.join(""));
  const exact = joined.slice(0, targetBytes);
  exact[exact.length - 1] = 10;
  return exact;
}

function chunkedResponse(chunks: ReadonlyArray<Uint8Array>, contentType: string): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": contentType } });
}

async function runFetch(target: Target, fetcher: ReturnType<typeof artifactNetwork>["fetcher"]): Promise<Fetched> {
  const layer = Layer.merge(outboundVia(fetcher), webCrypto);
  return Effect.runPromise(Effect.provide(fetchArtifact(target), layer));
}

describe("artifact transport prefix exact-limit EOF handling", () => {
  it("accepts a chunked 200 OK document whose body length equals documentReadLimitBytes and rejects documentReadLimitBytes + 1", async () => {
    const network = artifactNetwork();
    const exactDoc = exactSizeLog(documentReadLimitBytes);
    const oversizedDoc = new Uint8Array(documentReadLimitBytes + 1);
    oversizedDoc.set(exactDoc);
    oversizedDoc[documentReadLimitBytes] = 10;

    const exactUrl = network.upload(1, () =>
      chunkedResponse([exactDoc.subarray(0, 1_048_576), exactDoc.subarray(1_048_576)], "text/plain; charset=utf-8"),
    );
    const oversizedUrl = network.upload(2, () =>
      chunkedResponse([oversizedDoc.subarray(0, documentReadLimitBytes), oversizedDoc.subarray(documentReadLimitBytes)], "text/plain; charset=utf-8"),
    );

    const exactResult = await runFetch(
      {
        url: exactUrl,
        expectation: { rowId: "backend-logs", expectedKind: "document", extension: ".log", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(exactResult).toEqual({
      status: "ok",
      contentSha256: sha256Hex(exactDoc),
      transient: false,
    });

    const oversizedResult = await runFetch(
      {
        url: oversizedUrl,
        expectation: { rowId: "backend-logs", expectedKind: "document", extension: ".log", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(oversizedResult).toEqual({
      status: "artifact-invalid",
      detail: incompleteDocumentDetail,
      transient: false,
    });
  });

  it("refuses an untrusted initial artifact URL without making a request", async () => {
    const network = artifactNetwork();
    for (const url of [
      "https://example.com/evidence.png",
      "http://github.com/user-attachments/assets/00000000-0000-4000-8000-000000000001",
      "https://github.com:8443/user-attachments/assets/00000000-0000-4000-8000-000000000001",
    ]) {
      const result = await runFetch(
        {
          url,
          expectation: { rowId: "before-screenshots", expectedKind: "image", extension: ".png", fullContentLimit: undefined },
          credential: undefined,
          timeoutMs: 10_000,
        },
        network.fetcher,
      );
      expect(result).toEqual({
        status: "artifact-untrusted-redirect",
        detail: "initial artifact host is not trusted",
        transient: false,
      });
    }
    expect(network.seen).toEqual([]);
  });

  it("preserves full contentSha256 on a chunked 200 OK image at the 65536-byte limit and leaves larger images partial", async () => {
    const network = artifactNetwork();
    const validExactPng = exactSizePng(imageReadLimitBytes);
    const largerPng = exactSizePng(imageReadLimitBytes + 64);

    const validUrl = network.upload(10, () =>
      chunkedResponse(
        [validExactPng.subarray(0, 32_768), validExactPng.subarray(32_768), new Uint8Array(0)],
        "image/png",
      ),
    );
    const partialChunkedUrl = network.upload(12, () =>
      chunkedResponse([largerPng.subarray(0, imageReadLimitBytes), largerPng.subarray(imageReadLimitBytes)], "image/png"),
    );
    const partialRangedUrl = network.upload(13, (request) => ranged(largerPng, "image/png", request));

    const validResult = await runFetch(
      {
        url: validUrl,
        expectation: { rowId: "before-screenshots", expectedKind: "image", extension: ".png", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(validResult).toEqual({
      status: "ok",
      contentSha256: sha256Hex(validExactPng),
      transient: false,
    });

    const partialChunkedResult = await runFetch(
      {
        url: partialChunkedUrl,
        expectation: { rowId: "before-screenshots", expectedKind: "image", extension: ".png", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(partialChunkedResult).toEqual({
      status: "ok",
      transient: false,
    });

    const partialRangedResult = await runFetch(
      {
        url: partialRangedUrl,
        expectation: { rowId: "before-screenshots", expectedKind: "image", extension: ".png", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(partialRangedResult).toEqual({
      status: "ok",
      transient: false,
    });
  });

  it("refuses a truncated chunked 200 OK PNG missing IEND whose length equals the 65536-byte read limit", async () => {
    const network = artifactNetwork();
    const truncatedExactPng = exactSizePng(imageReadLimitBytes + 12).subarray(0, imageReadLimitBytes);
    const truncatedUrl = network.upload(11, () => chunkedResponse([truncatedExactPng], "image/png"));

    const truncatedResult = await runFetch(
      {
        url: truncatedUrl,
        expectation: { rowId: "before-screenshots", expectedKind: "image", extension: ".png", fullContentLimit: undefined },
        credential: Redacted.make("ghs_test_token_000000000000000000000000"),
        timeoutMs: 10_000,
      },
      network.fetcher,
    );
    expect(truncatedResult).toEqual({
      status: "artifact-kind-mismatch",
      detail: "expected image, received unrecognized bytes",
      transient: false,
    });
  });
});
