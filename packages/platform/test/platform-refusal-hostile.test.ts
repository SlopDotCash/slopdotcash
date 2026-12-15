import { assert, describe, it } from "@effect/vitest";
import { failureText, stepRefusal } from "../src/refusal.ts";

describe("refusal", () => {
  it('A refusal whose fields throw when read is unnamed, not a crash (spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window")', () => {
    const hostile: Record<string, unknown> = {};
    Object.defineProperty(hostile, "reason", {
      get() {
        throw new Error("boom");
      },
    });
    const proxy = new Proxy(
      {},
      {
        get() {
          throw new Error("trap");
        },
      },
    );
    assert.deepStrictEqual(
      {
        hostileText: failureText(hostile),
        proxyText: failureText(proxy),
        proxyStep: stepRefusal(proxy),
        ordinary: failureText({ _tag: "EvidenceRefused", reason: "Value census repeats a source" }),
      },
      {
        hostileText: "Failure",
        proxyText: "Failure",
        proxyStep: undefined,
        ordinary: "Value census repeats a source",
      },
    );
  });
});
