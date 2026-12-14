// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"; spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assetSymbol } from "../src/kernels/assetText.ts";
import { ProjectLinks } from "../src/screens/projects/ProjectLinks.tsx";

type Asset = { readonly network: string; readonly kind: "native" | "stablecoin" | "token"; readonly address: string; readonly symbol: string; readonly decimals: number };

const live = (id: string, network: string, vault: string, rewardAsset: Asset) => ({
  id,
  rewardAsset,
  escrow: { deployments: [{ network, vault, asset: rewardAsset.address }] },
});

const teeny = live("teeny-s-brain", "solana-mainnet", "3ELrfC5SDeoSuf9Zn9BEYUAxkxJasj7mBW2bHPuhBJCr", {
  network: "solana",
  kind: "token",
  address: "2AF7CqwieUjUPALL7icuZtL3X7wENdjUjGBMmfV2pump",
  symbol: "TINY",
  decimals: 6,
});
const hyperliquid = live("hyperliquid-source", "solana-mainnet", "7PJ9FvVQaiNEiGDPDc4dytUinerkhWJq3qFd8bGp5PVK", {
  network: "solana",
  kind: "token",
  address: "ABkr21iDncsKabf4CVfXuvkUjCWQkJszGyASL9M7pump",
  symbol: "EPYH",
  decimals: 6,
});
const pumpfun = live("pumpfun-source", "solana-mainnet", "DF4GtzFxZ5gMZhbS5ntMaTRFKepcHMqEX2YRHrQ48ahk", {
  network: "solana",
  kind: "token",
  address: "35fWL6pdJqpconRZPrawUAQegw1QF3p2tgN7mzhTpump",
  symbol: "PMUP",
  decimals: 6,
});
const flyAi = live("fly-ai", "robinhood-mainnet", "0x6fab5c484af57ab54dfe0d7ec628e05f2a813c89", {
  network: "robinhood",
  kind: "token",
  address: "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c",
  symbol: "FLYAI",
  decimals: 18,
});
const slop = live("slopdotcash", "base-mainnet", "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36", {
  network: "base",
  kind: "stablecoin",
  address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  symbol: "USDC",
  decimals: 6,
});

const chainLine = (record: unknown) => renderToStaticMarkup(createElement(ProjectLinks, { record })).replace(/<[^>]+>/gu, "");

describe("the project page's chain line names a project's own token as its ticker", () => {
  it("writes the one-dollar ticker the pool line above it uses, for Solana and EVM project tokens", () => {
    expect([teeny, hyperliquid, pumpfun, flyAi].map((project) => ({ id: project.id, chain: chainLine(project), pool: assetSymbol(project.rewardAsset) }))).toEqual([
      { id: "teeny-s-brain", chain: "Chain: Solana ($TINY)", pool: "$TINY" },
      { id: "hyperliquid-source", chain: "Chain: Solana ($EPYH)", pool: "$EPYH" },
      { id: "pumpfun-source", chain: "Chain: Solana ($PMUP)", pool: "$PMUP" },
      { id: "fly-ai", chain: "Chain: Robinhood Chain ($FLYAI)", pool: "$FLYAI" },
    ]);
  });

  it("keeps approved stablecoins and native coins without a prefix, and never doubles a stored dollar", () => {
    const stored = live("stored-dollar", "solana-mainnet", "3ELrfC5SDeoSuf9Zn9BEYUAxkxJasj7mBW2bHPuhBJCr", { ...teeny.rewardAsset, symbol: "$$TINY" });
    const native = { escrow: { deployments: [{ network: "solana-mainnet", asset: "11111111111111111111111111111111" }] } };
    expect({ usdc: chainLine(slop), native: chainLine(native), stored: chainLine(stored) }).toEqual({
      usdc: "Chain: Base (USDC)",
      native: "Chain: Solana (SOL)",
      stored: "Chain: Solana ($TINY)",
    });
  });
});
