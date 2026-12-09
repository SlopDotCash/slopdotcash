// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"; spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { vectors } from "../../../kernels/vectors.ts";
import { receiptPresentation, relatedPartyPresentation } from "./labels.ts";

export const unknownReceiptStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof receiptPresentation>
>(
  [
    ["pending", { tone: "Neutral", icon: "Dot", label: "pending" }],
    ["mystery_state", { tone: "Neutral", icon: "Dot", label: "mystery_state" }],
    ["constructor", { tone: "Neutral", icon: "Dot", label: "constructor" }],
    ["__proto__", { tone: "Neutral", icon: "Dot", label: "__proto__" }],
    ["toString", { tone: "Neutral", icon: "Dot", label: "toString" }],
  ],
  (state) => receiptPresentation(state),
);

export const unknownRelatedPartyStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof relatedPartyPresentation>
>(
  [
    ["pending", { tone: "Caution", icon: "Dot", label: "Pending" }],
    ["mystery_state", { tone: "Neutral", icon: "Dot", label: "mystery_state" }],
    ["constructor", { tone: "Neutral", icon: "Dot", label: "constructor" }],
    ["__proto__", { tone: "Neutral", icon: "Dot", label: "__proto__" }],
    ["toString", { tone: "Neutral", icon: "Dot", label: "toString" }],
  ],
  (state) => relatedPartyPresentation(state),
);
