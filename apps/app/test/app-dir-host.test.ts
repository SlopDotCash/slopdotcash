import { readFileSync } from "node:fs";
import net from "node:net";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";

// The app-dir probe in vite.config.ts only answers a Host that names an
// address, so a DNS-rebinding domain cannot read the local root path. The
// config module itself loads build plugins, so the guard is read from its
// source and run directly, like the static 404 brand test.
function namesAnAddress(): (host: string | undefined) => boolean {
  const source = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
  const match = /function namesAnAddress[\s\S]*?\n\}/u.exec(source);
  if (match === null) throw new Error("namesAnAddress not found in vite.config.ts");
  const js = match[0].replace("(host: string | undefined): boolean", "(host)");
  return runInNewContext(`${js}; namesAnAddress`, { URL, net }) as (host: string | undefined) => boolean;
}

describe("app-dir host guard", () => {
  test.each([
    ["localhost:5173", true],
    ["localhost.:5173", true],
    ["LOCALHOST.:5173", true],
    ["foo.localhost:5173", true],
    ["foo.localhost.:5173", true],
    ["127.0.0.1:5173", true],
    ["[::1]:5173", true],
    ["example.com:5173", false],
    ["localhost.example.com:5173", false],
    ["evil-localhost:5173", false],
    [".localhost:5173", false],
    ["localhost..:5173", false],
    [undefined, false],
  ])("Host %s names an address: %s", (host, expected) => {
    expect(namesAnAddress()(host)).toBe(expected);
  });
});
