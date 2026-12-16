import { describe, expect, it } from "vitest";
import { attachQaProbes, type QaPageLike } from "../evidence.ts";

describe("attachQaProbes", () => {
  it("a non-finite minimum error status does not record every response as failed", () => {
    const handlers = new Map<string, (arg: never) => void>();
    const page = {
      on: (event: string, listener: (arg: never) => void) => handlers.set(event, listener),
    } as unknown as QaPageLike;
    const probes = attachQaProbes(page, { minErrorStatus: Number.NaN });
    const respond = handlers.get("response") as (response: { url(): string; status(): number }) => void;
    respond({ url: () => "https://example.test/ok", status: () => 200 });
    respond({ url: () => "https://example.test/bad", status: () => 500 });
    expect(probes.failedRequests.map((request) => request.status)).toEqual([500]);
  });
});
