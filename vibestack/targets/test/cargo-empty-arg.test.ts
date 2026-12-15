import { describe, expect, it } from "vitest";
import { parseCargoRunCommand } from "../shared.ts";

describe("parseCargoRunCommand", () => {
  it("keeps an empty quoted argument to the binary", () => {
    expect(parseCargoRunCommand('cargo run --bin app -- "" x')?.binArgs).toEqual(["", "x"]);
    expect(parseCargoRunCommand("cargo run --bin app -- x")?.binArgs).toEqual(["x"]);
    expect(parseCargoRunCommand('cargo run --bin app -- "a b"')?.binArgs).toEqual(["a b"]);
  });
});
