import { describe, expect, it } from "vitest";
import { plainStoreTs } from "../../gen/store-ts.ts";

describe("plainStoreTs listeners", () => {
  it("keeps duplicate subscriptions as separate registrations", () => {
    const out = plainStoreTs("demo", "spec/demo.md", [
      "export type State = { readonly n: number };",
      "export const initial: State = { n: 0 };",
      "export function step(state: State, event: { readonly type: string }): State { return state; }",
      "export function enabled(state: State, event: { readonly type: string }): boolean { return true; }",
      "export function parseEvent(input: unknown): { readonly type: string } | undefined { return undefined; }",
      "export function parseState(input: unknown): State | undefined { return undefined; }",
    ].join("\n"));
    expect(out).toContain("const listeners: (() => void)[] = [];");
    expect(out).toContain("listeners.push(listener)");
    expect(out).toContain("listeners.splice(at, 1)");
    expect(out).not.toContain("new Set<() => void>()");
  });
});
