import { Effect } from "effect";
import { outboundVia } from "@repo/platform/http";
import { webCrypto } from "@repo/platform/crypto";
import { expect, it } from "vitest";
import { lookupRepository, publicGitHub } from "../src/projects/github/lookup.vibe";

it('refuses a repository owner that cannot be a GitHub login before any lookup (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', async () => {
  const status = await Effect.runPromise(lookupRepository("a.b/tool").pipe(
    Effect.provide(publicGitHub({ token: undefined, apiOrigin: undefined })),
    Effect.provide(outboundVia({ fetch: () => Promise.reject(new Error("unexpected outbound request")) })),
    Effect.provide(webCrypto),
    Effect.match({ onFailure: (error) => error.status, onSuccess: () => 200 }),
  ));
  expect(status).toBe(400);
});
