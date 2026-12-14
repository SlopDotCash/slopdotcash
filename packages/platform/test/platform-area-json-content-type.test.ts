import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { Area, areaLayer } from "../src/testing/area.ts";

describe("platform area answer content type", () => {
  it("parses a JSON answer whose content type is written in another case", async () => {
    const layer = areaLayer({
      module:
        'export default { fetch: () => new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "Application/JSON; Charset=UTF-8" } }) };',
      migrate: false,
    });
    const answer = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const area = yield* Area;
          return yield* area.get("/");
        }),
      ).pipe(Effect.provide(layer)),
    );
    expect(answer.body).toEqual({ ok: true });
  });
});
