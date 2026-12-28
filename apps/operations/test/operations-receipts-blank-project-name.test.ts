// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { receiptsFrom } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const asset = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const tx = `0x${"a".repeat(64)}`;
const previous = [{
  anchor: "proj-2026-11",
  url: "https://slop.cash/receipts#proj-2026-11",
  projectId: "proj",
  project: "Previous Name",
  month: "2026-11",
  network: "base-mainnet",
  networkName: "Base",
  asset: "USDC",
  assetAddress: asset,
  stable: true,
  contributors: 1,
  total: "1",
  fee: "0.02",
  feeExact: true,
  recipients: [],
  own: null,
  privateRecords: false,
  reserved: null,
  firstSentAt: "2026-11-01T00:00:00.000Z",
  lastSentAt: "2026-11-01T00:00:00.000Z",
  publishedAt: "2026-11-02T00:00:00.000Z",
  merges: null,
}];
const input = (name: unknown, prev: typeof previous | [] = []) => ({
  payments: [{
    id: "p1", projectId: "proj", network: "base-mainnet", month: "2026-11",
    asset, decimals: 6, net: 1000000n, tx, indexedAt: "2026-11-01T00:00:00.000Z",
  }],
  recipients: new Map([["p1", { actor: "12345", login: "alice" }]]),
  projects: new Map([["proj", { name }]]),
  totals: new Map([[`proj|base-mainnet|${asset}`, { paid: 1000000n, fees: 20408n, reserved: 0n }]]),
  confirmed: new Set([`base-mainnet:${tx}`]),
  previous: prev,
  now: new Date("2026-12-01T00:00:00.000Z"),
  teamIds: [],
});

describe("receipts project name", () => {
  it(`falls back to the project id when the name is only whitespace (${citation})`, () => {
    expect(receiptsFrom(input("   "))[0]?.project).toBe("proj");
    expect(receiptsFrom(input(""))[0]?.project).toBe("proj");
  });

  it(`keeps the previously published name when the name is only whitespace (${citation})`, () => {
    expect(receiptsFrom(input("\t \n", previous))[0]?.project).toBe("Previous Name");
  });

  it(`publishes a real name trimmed (${citation})`, () => {
    expect(receiptsFrom(input("  Real Name  "))[0]?.project).toBe("Real Name");
  });
});
