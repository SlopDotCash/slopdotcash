// spec/security/forwarding.md, "A separate exact advisory read links one verified receipt to the saved case"
import { vectors } from "../../../kernels/vectors.ts";
import { advisoryStateLabel } from "./advisoryState.ts";

export const advisoryStatesNameOnlyKnownStatesAndPassUnknownOnesThrough = vectors<string | null | undefined, string | undefined>(
  [
    ["triage", "Open, in triage"],
    ["draft", "Open, draft"],
    ["published", "Published"],
    ["closed", "Closed"],
    ["reopened", "reopened"],
    ["constructor", "constructor"],
    ["toString", "toString"],
    ["__proto__", "__proto__"],
    ["", undefined],
    [null, undefined],
    [undefined, undefined],
  ],
  advisoryStateLabel,
);
