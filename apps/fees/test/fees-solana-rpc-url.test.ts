// spec/fees/submissionFeeSends.md, "A Solana configuration error fails only the Solana ledger and never stops the EVM ledgers"
import { describe, expect, it } from "vitest";
import { isAllowedSolanaRpcUrl } from "../src/submissionFee/solanaProgram.ts";

const citation = 'spec/fees/submissionFeeSends.md, "A Solana configuration error fails only the Solana ledger and never stops the EVM ledgers"';

describe("Solana submission-fee RPC URL validation", () => {
  it(`rejects userinfo authority-confusion, non-loopback http, and malformed URLs (${citation})`, () => {
    for (const bad of [
      "http://127.0.0.1:80@attacker.example/rpc",
      "http://localhost:80@attacker.example/rpc",
      "http://@127.0.0.1:8899/rpc",
      "https://user:pass@rpc.example/solana",
      "https://@rpc.example/solana",
      "https://",
      "https://not a url",
      "http://api.mainnet-beta.solana.com",
      "http://127.0.0.2:8899",
      "javascript:alert(1)",
      "",
    ]) {
      expect(isAllowedSolanaRpcUrl(bad)).toBe(false);
    }
  });

  it(`accepts clean https URLs and loopback http URLs (${citation})`, () => {
    for (const good of [
      "https://api.mainnet-beta.solana.com",
      "https://rpc.example.com:8899/path",
      "http://127.0.0.1",
      "http://127.0.0.1:8899",
      "http://127.0.0.1:8899/rpc",
      "http://localhost",
      "http://localhost:8899/rpc",
      "http://[::1]:8899",
    ]) {
      expect(isAllowedSolanaRpcUrl(good)).toBe(true);
    }
  });
});
