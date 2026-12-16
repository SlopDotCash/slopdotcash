import { describe, expect, it } from "vitest";
import { parseSlitherJson } from "../../targets/solidity.ts";

describe("parseSlitherJson", () => {
  it("keeps findings when a log line follows the JSON", () => {
    const json = JSON.stringify({ results: { detectors: [{ impact: "High", check: "reentrancy", description: "bad } { \"quoted\"" }] } });
    expect(parseSlitherJson(`${json}\nINFO:Slither:done`).findings).toHaveLength(1);
    expect(parseSlitherJson(`INFO:start\n${json}`).findings).toHaveLength(1);
    expect(parseSlitherJson(json).findings).toHaveLength(1);
    expect(parseSlitherJson("no json")).toEqual({ ok: true, tool: "slither", findings: [] });
  });
});
