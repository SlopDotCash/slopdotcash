import { describe, expect, it } from "vitest";
import { parseCargoRunCommand } from "../../targets/shared.ts";

describe("parseCargoRunCommand", () => {
  it("keeps an empty quoted argument as an argument", () => {
    expect(parseCargoRunCommand('cargo run --bin app -- "" second')?.binArgs).toEqual(["", "second"]);
  });

  it("does not let an empty quoted flag value swallow the next flag", () => {
    expect(parseCargoRunCommand('cargo run --bin app --features "" --release')).toBeUndefined();
    expect(parseCargoRunCommand('cargo run --bin app -- ""')?.binArgs).toEqual([""]);
  });
});
