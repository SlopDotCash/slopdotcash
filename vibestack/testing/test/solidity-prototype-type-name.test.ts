import { afterAll, describe, expect, it } from "vitest";
import { emitSolidityModule } from "../../gen/solidity.ts";
import { compileSpecMarkdown, createTempTracker } from "../../targets/test/_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

const SPEC_MD = `# Shelf

## Types

### Shelf types

\`\`\`quint
import num.* from "./num"

type Address = str
type Mode = Open | Shut
type Tally = { count: U64 }

type State = { mode: Mode, tally: Tally, owner: Address }

type StepOut = { state: State, out: List[str] }
\`\`\`

## Initial state

### Shelf starts open

\`\`\`quint
pure val initial: State = { mode: Open, tally: { count: 0 }, owner: "" }
\`\`\`

## Transitions

### Close the shelf

\`\`\`quint
pure def canClose(s: State, by: Address): bool = s.mode == Open and by != ""

pure def close(s: State, by: Address): StepOut =
  { state: { ...s, mode: Shut, owner: by }, out: List() }
\`\`\`

## Rules

### A shut shelf has an owner

\`\`\`quint
pure def alwaysShutOwned(s: State): bool = s.mode == Open or s.owner != ""
\`\`\`
`;

describe("Solidity builtin type tables", () => {
  it("emits a local type named like an Object member instead of treating it as a builtin", async () => {
    const { model } = await compileSpecMarkdown(temps.makeTempDir, "shelf", SPEC_MD, "vs-sol-proto");
    const renamed: Record<string, string> = { Mode: "toString", Tally: "constructor" };
    const ir = { ...model.ir, localTypedefs: model.ir.localTypedefs.map((d) => (Object.hasOwn(renamed, d.name) ? { ...d, base: renamed[d.name] } : d)) };
    const emitted = emitSolidityModule(ir);
    const contents = emitted.files.map((f) => f.content).join("\n");
    expect(emitted.interfaceContent).toContain("enum ToString { Open, Shut }");
    expect(emitted.interfaceContent).toMatch(/struct Constructor \{\s+uint64 count;\s+\}/);
    expect(emitted.interfaceContent).toContain("address owner;");
    expect(contents).toContain("snap.mode == IShelf.ToString.Open");
  }, 120_000);
});
