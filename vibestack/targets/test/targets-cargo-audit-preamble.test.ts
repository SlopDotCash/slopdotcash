import { describe, expect, it } from "vitest";
import { parseCargoAuditJson } from "../solana.ts";

describe("parseCargoAuditJson", () => {
  it("finds the advisories when other output surrounds the JSON", () => {
    const json = JSON.stringify({ vulnerabilities: { list: [{ advisory: { id: "RUSTSEC-1", title: "bad" }, package: { name: "x", version: "1" } }] } });
    const parsed = parseCargoAuditJson(`warning: {cfg} is set\n${json}\nfinished {ok}`);
    expect(parsed.ok).toBe(false);
    expect(parsed.advisories).toEqual(["[RUSTSEC-1] (x@1) bad"]);
    expect(parseCargoAuditJson('{"vulnerabilities":{"list":[]}}')).toEqual({ ok: true, advisories: [] });
    expect(parseCargoAuditJson("")).toEqual({ ok: true, advisories: [] });
  });
});
