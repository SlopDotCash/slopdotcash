import { describe, expect, it } from "vitest";
import { depotEnv } from "../depot.ts";

const env = (nodeBin: string, path: string) => depotEnv({ depot: { root: "/depot", store: "linked" }, repoKey: "repo", nodeBin, path, turboLinked: true }).PATH;

describe("depotEnv PATH", () => {
  it("does not create an empty PATH entry from an empty side", () => {
    expect(env("/node/bin", "")).toBe("/node/bin");
    expect(env("", "/usr/bin")).toBe("/usr/bin");
    expect(env("", "")).toBe("");
  });
  it("still puts the pinned Node first", () => {
    expect(env("/node/bin", "/usr/bin:/bin")).toBe("/node/bin:/usr/bin:/bin");
  });
});
