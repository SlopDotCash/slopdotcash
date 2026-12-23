// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { describe, expect, it } from "vitest";
import { targetIdOf } from "../src/platform/hashScroll.ts";
describe("fragment recorded padded or without its hash", () => {
  it("still names its section", () => {
    expect(targetIdOf("#%20wallets%20")).toBe("wallets");
    expect(targetIdOf("# wallets ")).toBe("wallets");
    expect(targetIdOf("wallets")).toBe("wallets");
    expect(targetIdOf(" wallets ")).toBe("wallets");
  });
  it("still names nothing for an empty, bare or undecodable fragment and reads an ordinary one as before", () => {
    expect(targetIdOf("#wallets")).toBe("wallets");
    expect(targetIdOf("#my%20section")).toBe("my section");
    expect(targetIdOf("")).toBe("");
    expect(targetIdOf("#")).toBe("");
    expect(targetIdOf("   ")).toBe("");
    expect(targetIdOf("#%zz")).toBe("");
  });
});
