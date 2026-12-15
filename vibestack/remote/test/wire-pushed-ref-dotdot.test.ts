import { describe, expect, it } from "vitest";
import { decodeToBox } from "../wire.ts";

const line = (ref: string) => JSON.stringify({ n: 1, t: "pushed", state: "a".repeat(40), ref });

describe("decodeToBox pushed", () => {
  it("refuses a ref that climbs out of refs/vs", () => {
    expect(() => decodeToBox(line("refs/vs/../../heads/main"))).toThrow();
    expect(() => decodeToBox(line("refs/vs//x"))).toThrow();
    expect(decodeToBox(line("refs/vs/job-1"))).toEqual({ n: 1, frame: { t: "pushed", state: "a".repeat(40), ref: "refs/vs/job-1" } });
  });
});
