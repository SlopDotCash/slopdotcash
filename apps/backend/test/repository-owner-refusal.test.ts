import { Effect } from "effect";
import { outboundVia } from "@repo/platform/http";
import { webCrypto } from "@repo/platform/crypto";
import { expect, it } from "vitest";
import { lookupRepository, publicGitHub } from "../src/projects/github/lookup.vibe";

it("refuses malformed repository owners before checking lookup availability", async () => {
  const status = await Effect.runPromise(lookupRepository("a.b/tool").pipe(
    Effect.provide(publicGitHub({ token: undefined, apiOrigin: undefined })),
    Effect.provide(outboundVia({ fetch: async () => { throw new Error("unexpected outbound request"); } })),
    Effect.provide(webCrypto),
    Effect.match({ onFailure: (error) => error.status, onSuccess: () => 200 }),
  ));
  expect(status).toBe(400);
});
