// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { outboundVia } from "@repo/platform/http";
import { verifyReferencedArtifacts } from "../src/collect/evidence/artifacts.vibe";

const rows = [{ id: "domain-artifacts", label: "Domain artifacts" }];

async function status(filename: string, contentType: string, text: string) {
  const url = `https://github.com/ada/widgets/releases/download/pr-evidence/${filename}`;
  const body = `<!-- evidence-row:domain-artifacts -->\n[Evidence](${url})`;
  const fetcher = {
    fetch: () =>
      Promise.resolve(
        new Response(text, {
          status: 200,
          headers: { "content-type": contentType, "content-length": String(new TextEncoder().encode(text).length) },
        }),
      ),
  };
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
  return verified.findings[0]?.status;
}

describe("points document JSON shape follows the file extension over a conflicting content type", () => {
  it("accepts pretty-printed .json evidence served as ndjson", async () => {
    const text = JSON.stringify(
      { service: "api", status: "ok", entries: [{ level: "info", message: "started and healthy" }] },
      null,
      2,
    );
    expect(await status("evidence.json", "application/x-ndjson", text)).toBe("ok");
  });

  it("accepts .jsonl evidence served as application/json", async () => {
    const text = [
      JSON.stringify({ service: "api", status: "started", level: "info" }),
      JSON.stringify({ service: "api", status: "finished", level: "info" }),
    ].join("\n");
    expect(await status("evidence.jsonl", "application/json", text)).toBe("ok");
  });

  it("still refuses malformed .json evidence whatever the content type says", async () => {
    const text = "service api status unknown because this record never became json at all";
    expect(await status("evidence.json", "application/x-ndjson", text)).toBe("artifact-invalid");
  });
});
