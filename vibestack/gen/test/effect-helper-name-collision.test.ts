import { describe, expect, it } from "vitest";
import { effectAdapterVibe } from "../vibe.ts";

const generated = (extra: string) => [
  "export type State = { count: number };",
  "export const initial: State = { count: 0 };",
  extra,
  'export function step(state: State, event: { type: "inc" }): State { return state; }',
  'export function enabled(state: State, event: { type: "inc" }): boolean { return true; }',
  'export function parseEvent(input: unknown): { type: "inc" } | undefined { return undefined; }',
  "export function parseState(input: unknown): State | undefined { return undefined; }",
].join("\n");

describe("effectAdapterVibe helper names", () => {
  it("refuses a definition named like a generated snapshot helper", () => {
    expect(() => effectAdapterVibe("foo", "spec/foo.md", generated("export const snapshot_foo: number = 1;"), "test"))
      .toThrow(/snapshot_foo/);
    expect(effectAdapterVibe("foo", "spec/foo.md", generated("export const other: number = 1;"), "test"))
      .toContain("snapshot_foo");
  });
});
