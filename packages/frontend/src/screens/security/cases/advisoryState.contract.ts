// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { vectors } from "../../../kernels/vectors.ts";
import { advisoryStateLabel } from "./advisoryState.ts";

export const advisoryStatesNameOnlyKnownStates = vectors<string | null | undefined, string | undefined>(
  [
    ["triage", "Open, in triage"],
    ["draft", "Open, draft"],
    ["published", "Published"],
    ["closed", "Closed"],
    ["reopened", undefined],
    ["constructor", undefined],
    ["toString", undefined],
    ["__proto__", undefined],
    ["", undefined],
    [null, undefined],
    [undefined, undefined],
  ],
  advisoryStateLabel,
);
