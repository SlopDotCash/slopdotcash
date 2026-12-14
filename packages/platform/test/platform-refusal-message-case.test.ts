// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { Effect, Stream } from "effect";
import { expect, test } from "vitest";
import { refusalMessage } from "../src/github/errors.vibe";

function response(contentType: string) {
  const bytes = new TextEncoder().encode(JSON.stringify({ message: "API rate limit exceeded" }));
  return { headers: { "content-type": contentType }, stream: Stream.make(bytes) } as never;
}

test('a GitHub refusal labelled in another case still carries its message (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
  await expect(Effect.runPromise(refusalMessage(response("Application/JSON; charset=utf-8")))).resolves.toBe("API rate limit exceeded");
  await expect(Effect.runPromise(refusalMessage(response(" application/json ; charset=utf-8")))).resolves.toBe("API rate limit exceeded");
  await expect(Effect.runPromise(refusalMessage(response("application/jsonx")))).resolves.toBe("");
});
