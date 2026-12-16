import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { checkWagmiAbiSync } from "../solidity.ts";

const project = (artifactMutability: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wagmi-abi-"));
  fs.mkdirSync(path.join(root, "src/gen"), { recursive: true });
  fs.mkdirSync(path.join(root, "out"), { recursive: true });
  fs.writeFileSync(path.join(root, "wagmi.config.ts"), `export default { out: "src/gen/wagmi.ts" };\n`);
  fs.writeFileSync(path.join(root, "src/gen/wagmi.ts"),
    `export const tokenAbi = [{ type: "function", name: "balanceOf", inputs: [], outputs: [], stateMutability: "view" }] as const;\n`);
  fs.writeFileSync(path.join(root, "out/Token.abi.json"), JSON.stringify([
    { type: "function", name: "balanceOf", inputs: [], outputs: [], stateMutability: artifactMutability },
  ]));
  return root;
};

describe("checkWagmiAbiSync", () => {
  it("reports drift when only stateMutability changed", () => {
    expect(checkWagmiAbiSync(project("payable")).ok).toBe(false);
  });
  it("accepts a generated ABI that matches the artifact", () => {
    expect(checkWagmiAbiSync(project("view")).ok).toBe(true);
  });
});
