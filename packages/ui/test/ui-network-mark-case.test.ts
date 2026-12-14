import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isMarkedNetwork, NetworkMark, type NetworkMarkProps } from "../src/components/NetworkMark.tsx";

describe("ui network mark", () => {
  it("a network named in another case still wears its mark", () => {
    expect(isMarkedNetwork("base")).toBe(true);
    expect(isMarkedNetwork("SOLANA")).toBe(true);
    expect(isMarkedNetwork("base sepolia (test)")).toBe(true);
    expect(isMarkedNetwork("Base")).toBe(true);
    expect(isMarkedNetwork("unknown-net")).toBe(false);
  });

  it("a lowercase solana renders the Solana mark and an unknown network renders none", () => {
    const solana = renderToString(createElement(NetworkMark, { network: "solana" as NetworkMarkProps["network"] }));
    expect(solana).toContain("#14f195");
    const unknown = renderToString(createElement(NetworkMark, { network: "unknown-net" as NetworkMarkProps["network"] }));
    expect(unknown).not.toContain("<svg");
    expect(unknown).toContain("unknown-net");
  });
});
