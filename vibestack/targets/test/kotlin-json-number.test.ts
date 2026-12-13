import { afterAll, describe, expect, it } from "vitest";
import { emitKotlinModule } from "../kotlin.ts";
import { compileSpecMarkdown, createTempTracker } from "./_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

const COUNTER_SPEC_MD = `# Counter

## Types

### Counter types

\`\`\`quint
type State = {
  count: int
}
\`\`\`

## Initial state

### Starts at zero

\`\`\`quint
pure val initial: State = { count: 0 }
\`\`\`

## Transitions

### Increment counter

\`\`\`quint
pure def canIncrement(s: State, delta: int): bool =
  delta > 0

pure def increment(s: State, delta: int): State =
  { ...s, count: s.count + delta }
\`\`\`

## Rules

### Count never goes negative

\`\`\`quint
pure def alwaysNonNegative(s: State): bool = s.count >= 0
\`\`\`
`;

describe("generated Kotlin JSON numbers", () => {
  it("emits a number reader that takes the whole JSON number grammar and keeps only whole values", async () => {
    const { model } = await compileSpecMarkdown(temps.makeTempDir, "counter", COUNTER_SPEC_MD, "vs-kotlin-json-number");
    const emittedMod = emitKotlinModule(model.ir);
    expect(emittedMod.bridgeContent).toContain("if (src[pos] == '0') pos++ else while (pos < src.length && src[pos] in '0'..'9') pos++");
    expect(emittedMod.bridgeContent).toContain("if (pos >= src.length || src[pos] !in '0'..'9') return null");
    expect(emittedMod.bridgeContent).not.toContain("src[pos].isDigit()");
    expect(emittedMod.bridgeContent).toContain("if (pos < src.length && (src[pos] == 'e' || src[pos] == 'E')) {");
    expect(emittedMod.bridgeContent).toContain("java.math.BigDecimal(src.substring(start, pos)).longValueExact()");
    expect(emittedMod.bridgeContent).toContain("catch (e: ArithmeticException) { null } catch (e: NumberFormatException) { null }");
    expect(emittedMod.bridgeContent).not.toContain("src.substring(start, pos).toLongOrNull()");
  });
});
