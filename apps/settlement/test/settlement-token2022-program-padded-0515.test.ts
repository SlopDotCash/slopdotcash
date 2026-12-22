// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { describe, expect, it } from "vitest";
import { readMint, readRefusalMessage, readTokenAccount, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "../src/kernels/token2022.ts";

const mintBytes = () => {
  const bytes = new Uint8Array(82);
  bytes[44] = 6;
  bytes[45] = 1;
  return bytes;
};

describe("token program recording spelling", () => {
  it("names a padded token program the same as an ordinary one", () => {
    const mint = readMint({ program: ` ${TOKEN_PROGRAM} `, bytes: mintBytes(), mint: new Uint8Array(32) });
    expect(mint).toEqual({ kind: "Classic", program: TOKEN_PROGRAM, decimals: 6 });
    if (mint.kind !== "Classic") throw new Error("expected a classic mint");
    expect(readTokenAccount({ mint, program: ` ${TOKEN_PROGRAM} `, bytes: new Uint8Array(165) }))
      .toEqual({ kind: "TokenAccount", program: TOKEN_PROGRAM, extensions: [] });
    expect(readRefusalMessage({ reason: " mintauthority " as never })).toBe("Token-2022 mint authority is not disabled");
    expect(readRefusalMessage({ reason: " DuplicateExtension " as never, type: 7 })).toBe("Duplicate Token-2022 extension 7");
  });

  it("still names an ordinary token program as before", () => {
    expect(readMint({ program: TOKEN_PROGRAM, bytes: mintBytes(), mint: new Uint8Array(32) }))
      .toEqual({ kind: "Classic", program: TOKEN_PROGRAM, decimals: 6 });
    expect(readMint({ program: TOKEN_2022_PROGRAM.toLowerCase(), bytes: mintBytes(), mint: new Uint8Array(32) }).kind).toBe("Refused");
    expect(readRefusalMessage({ reason: "MintAuthority" })).toBe("Token-2022 mint authority is not disabled");
  });
});
