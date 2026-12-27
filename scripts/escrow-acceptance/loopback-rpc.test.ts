import { expect, test } from "bun:test";
import { isLoopbackRpc } from "./shared";

test("the whole 127.0.0.0/8 block counts as a loopback RPC", () => {
  expect(isLoopbackRpc("http://127.0.0.1:8899")).toBe(true);
  expect(isLoopbackRpc("http://127.0.0.2:8899")).toBe(true);
  expect(isLoopbackRpc("http://127.255.0.1:8899")).toBe(true);
  expect(isLoopbackRpc("http://[::ffff:127.0.0.1]:8899")).toBe(true);
  expect(isLoopbackRpc("http://128.0.0.1:8899")).toBe(false);
  expect(isLoopbackRpc("https://api.devnet.solana.com")).toBe(false);
});
