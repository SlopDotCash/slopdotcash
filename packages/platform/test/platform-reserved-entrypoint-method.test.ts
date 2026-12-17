import { Effect, Layer } from "effect";
import { describe, expect, it, vi } from "vitest";
vi.mock("cloudflare:workers", () => ({
  DurableObject: class DurableObject {},
  WorkerEntrypoint: class WorkerEntrypoint {},
}));
import { entrypoint } from "../src/entrypoints.ts";
describe("reserved entrypoint method", () => {
  it("a remote method named like a prototype member is refused", () => {
    expect(() => entrypoint(() => Layer.empty as never, { constructor: () => Effect.succeed(1) } as never)).toThrow(TypeError);
    const made = entrypoint(() => Layer.empty as never, { ping: () => Effect.succeed(1) } as never);
    expect(typeof (made.prototype as { ping?: unknown }).ping).toBe("function");
  });
});
