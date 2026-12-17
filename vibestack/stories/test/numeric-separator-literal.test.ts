import { expect, it } from "vitest";
import { literal } from "../analyze.ts";
import { tsApi } from "../../util.ts";

it("reads numeric separators in metadata literals", () => {
  const ts = tsApi() as any;
  const file = ts.createSourceFile("meta.ts", "export const meta = { args: { count: 1_000, offset: -2_500, mask: 0xFF_FF } };", ts.ScriptTarget.Latest, true);
  const object = file.statements[0].declarationList.declarations[0].initializer;
  expect(literal(ts, object)).toEqual({ args: { count: 1000, offset: -2500, mask: 65535 } });
});
