import { describe, expect, it } from "vitest";
import { tailSockets } from "../src/testing/cloudflare.ts";
describe("tail socket close", () => {
  it("a closed tail socket stays closed and sends nothing", () => {
    const seen: Array<{ sent: Array<string> }> = [];
    const socket = tailSockets(["frame"], "open", seen as never)("wss://example.test");
    expect(socket.readyState).toBe(1);
    socket.close();
    expect(socket.readyState).toBe(3);
    socket.send("late");
    expect(seen[0]?.sent).toEqual([]);
  });
});
