import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { artifact } from "../src/testing/chains/anvil.ts";
describe("artifact odd bytecode", () => {
  it("a foundry artifact with odd-length bytecode is refused", async () => {
    const directory = await mkdtemp(join(tmpdir(), "artifact-"));
    const odd = join(directory, "odd.json");
    const even = join(directory, "even.json");
    await writeFile(odd, JSON.stringify({ abi: [], bytecode: { object: "0x123" } }));
    await writeFile(even, JSON.stringify({ abi: [], bytecode: { object: "0x1234" } }));
    await expect(artifact(odd)).rejects.toThrow("no deployable bytecode");
    await expect(artifact(even)).resolves.toMatchObject({ bytecode: "0x1234" });
  });
});
