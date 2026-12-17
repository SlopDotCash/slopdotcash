import { describe, expect, it } from "vitest";
import { isCargoNetworkFailure } from "../shared.ts";

describe("isCargoNetworkFailure", () => {
  it("does not retry a compile error that merely mentions network", () => {
    expect(isCargoNetworkFailure("error[E0432]: unresolved import `crate::network::Client`")).toBe(false);
    expect(isCargoNetworkFailure("error: could not compile `networking` due to 1 previous error")).toBe(false);
  });
  it("still recognises real network failures", () => {
    expect(isCargoNetworkFailure("error: failed to download `serde`")).toBe(true);
    expect(isCargoNetworkFailure("spurious network error (3 tries remaining)")).toBe(true);
    expect(isCargoNetworkFailure("Could not resolve host: index.crates.io")).toBe(true);
  });
});
