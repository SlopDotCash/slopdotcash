// The tools' own tests: vibestack/{testing,stories,design,remote,emulate,qa}/test and targets/test/num-and-maps.
import { project } from "./vibestack/testing/vitest.ts";

export default project({
  root: import.meta.dirname,
  tests: [
    "vibestack/testing/test/*.test.ts",
    "vibestack/stories/test/*.test.ts",
    "vibestack/design/test/*.test.ts",
    "vibestack/remote/test/*.test.ts",
    "vibestack/emulate/test/*.test.ts",
    "vibestack/qa/test/*.test.ts",
    "vibestack/targets/test/num-and-maps.test.ts",
  ],
});
