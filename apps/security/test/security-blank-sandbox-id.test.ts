import { describe, expect, it, vi } from "vitest";
const opened: Array<{ id: string }> = [];
vi.mock("@cloudflare/sandbox", () => ({
  Sandbox: class Sandbox {},
  getSandbox: (_runner: unknown, id: string) => {
    opened.push({ id });
    return { id };
  },
}));
import { openSandbox } from "../src/workers/sandbox.classes.ts";
describe("blank sandbox id", () => {
  it("a blank sandbox id is refused and a spaced id reads trimmed", () => {
    expect(() => openSandbox({} as never, "   ", "rpc" as never)).toThrow(RangeError);
    openSandbox({} as never, "  box-1  ", "rpc" as never);
    expect(opened.at(-1)?.id).toBe("box-1");
  });
});
