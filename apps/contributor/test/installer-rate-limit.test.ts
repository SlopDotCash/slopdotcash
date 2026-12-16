// spec/contributor/skillAuthority.md, "Story: Resolve every immutable object with its own bounded retry"
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createInstallCommand, productionAuthority } from "../src/render/installerProgram.ts";

function rateLimitDetail(reset: string, retryAfter: string): string {
  const command = createInstallCommand({
    artifactOrigin: "https://slop.cash",
    skillsRoot: "skills",
    skillName: "slop",
    skillRepositoryPath: "skills/slop",
    authority: productionAuthority,
  });
  if (command.kind !== "text") throw new Error("expected an install command");
  const start = command.text.indexOf("<<'PY'\n");
  const end = command.text.indexOf("\nPY", start);
  if (start < 0 || end < 0) throw new Error("expected an embedded Python program");
  const embedded = command.text.slice(start + 7, end);
  const fnStart = embedded.indexOf("def rate_limit_detail");
  const fnEnd = embedded.indexOf("\ndef fetch_bytes_once", fnStart);
  if (fnStart < 0 || fnEnd < 0) throw new Error("expected rate_limit_detail");
  const program = "import math, re, time\ngithub_token = None\n" + embedded.slice(fnStart, fnEnd);
  const driver = [
    program,
    "import email.message, sys, urllib.error",
    "headers = email.message.Message()",
    "headers['X-RateLimit-Remaining'] = '0'",
    "headers['X-RateLimit-Limit'] = '60'",
    `headers['X-RateLimit-Reset'] = ${JSON.stringify(reset)}`,
    `headers['Retry-After'] = ${JSON.stringify(retryAfter)}`,
    "error = urllib.error.HTTPError('https://api.github.com/', 403, 'Forbidden', headers, None)",
    "print(rate_limit_detail(error, False))",
  ].join("\n");
  return execFileSync("python3", ["-c", driver], { encoding: "utf8" }).trim();
}

describe("installer rate-limit detail", () => {
  it("falls back to Retry-After when the reset epoch is out of range (spec/contributor/skillAuthority.md, \"HTTP rate-limit responses retain the diagnostic and fail the read\")", () => {
    expect(rateLimitDetail("999999999999999999", "120")).toContain("retry after 120s");
  });

  it("still reports an in-range reset epoch (spec/contributor/skillAuthority.md, \"HTTP rate-limit responses retain the diagnostic and fail the read\")", () => {
    expect(rateLimitDetail("1893456000", "120")).toContain("resets at 2030-01-01T00:00:00Z");
  });
});
