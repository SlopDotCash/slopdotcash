// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

const citation = 'spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"';

describe(`errorText (${citation})`, () => {
  it("an invisible character inside a URL scheme does not defeat redaction", () => {
    expect(errorText("failed https\u200b://user:secret@rpc.example.com/path now")).toBe("failed <url> now");
    expect(errorText("failed https://user:secret@rpc.example.com/path now")).toBe("failed <url> now");
  });

  it("invisible and bidi characters do not ride in the error text", () => {
    expect(errorText("error \u202etxt.exe\u202c done")).toBe("error txt.exe done");
    expect(errorText("\u200b".repeat(30))).toBe("unknown error");
  });
});
