// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { outboundVia } from "@repo/platform/http";
import { verifyReferencedArtifacts } from "../src/collect/evidence/artifacts.vibe";

const attachment = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";
const body = `<!-- evidence-row:backend-logs -->\n[Backend logs](${attachment})`;
const rows = [{ id: "backend-logs", label: "Backend logs" }];

function logBytes(targetBytes: number): Uint8Array {
  const lines: string[] = [];
  let length = 0;
  let index = 0;
  while (length < targetBytes) {
    const line = `2026-12-07T23:00:00.000Z INFO GET /api/v1/projects?page=${index} HTTP/1.1 200 12ms req=${index.toString(16)}\n`;
    lines.push(line);
    length += line.length;
    index += 1;
  }
  const joined = new TextEncoder().encode(lines.join(""));
  const exact = joined.slice(0, targetBytes);
  exact[exact.length - 1] = 10;
  return exact;
}

async function verify(response: Response) {
  const fetcher = { fetch: () => Promise.resolve(response) };
  const layer = Layer.merge(outboundVia(fetcher), webCrypto);
  const verified = await Effect.runPromise(
    Effect.provide(
      verifyReferencedArtifacts(body, rows, {
        repositories: ["ada/widgets"],
        contentDigestLimitBytes: 65_536,
        transientRetries: 0,
        transientRetryDelayMs: 0,
      }),
      layer,
    ),
  );
  return verified.findings.map((finding) => ({ status: finding.status, contentSha256: finding.contentSha256 ?? null }));
}

describe("points evidence ranged response framing", () => {
  it("does not call a truncated full-file Content-Range read complete", async () => {
    const bytes = logBytes(100_000);
    const findings = await verify(
      new Response(new Uint8Array(bytes), {
        status: 206,
        headers: {
          "content-type": "text/plain",
          "content-length": String(bytes.length),
          "content-range": `bytes 0-${bytes.length - 1}/${bytes.length}`,
        },
      }),
    );
    expect(findings).toEqual([{ status: "artifact-invalid", contentSha256: null }]);
  });

  it("refuses conflicting Content-Length and Content-Range headers", async () => {
    const bytes = logBytes(2_000);
    const findings = await verify(
      new Response(new Uint8Array(bytes), {
        status: 206,
        headers: {
          "content-type": "text/plain",
          "content-length": "50",
          "content-range": `bytes 0-${bytes.length - 1}/${bytes.length}`,
        },
      }),
    );
    expect(findings).toEqual([{ status: "artifact-invalid", contentSha256: null }]);
  });

  it("accepts a full-file Content-Range read once every declared byte arrives", async () => {
    const bytes = logBytes(2_000);
    const findings = await verify(
      new Response(new Uint8Array(bytes), {
        status: 206,
        headers: {
          "content-type": "text/plain",
          "content-length": String(bytes.length),
          "content-range": `bytes 0-${bytes.length - 1}/${bytes.length}`,
        },
      }),
    );
    expect(findings[0]?.status).toBe("ok");
    expect(findings[0]?.contentSha256).toMatch(/^[0-9a-f]{64}$/u);
  });
});
