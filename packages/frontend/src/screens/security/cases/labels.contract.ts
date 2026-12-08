import { vectors } from "../../../kernels/vectors.ts";
import { receiptPresentation, relatedPartyPresentation } from "./labels.ts";

export const unknownReceiptStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof receiptPresentation>
>(
  [
    ["pending", { label: "pending", tone: "Neutral", icon: "Dot" }],
    ["mystery_state", { label: "mystery_state", tone: "Neutral", icon: "Dot" }],
    ["constructor", { label: "constructor", tone: "Neutral", icon: "Dot" }],
    ["__proto__", { label: "__proto__", tone: "Neutral", icon: "Dot" }],
    ["toString", { label: "toString", tone: "Neutral", icon: "Dot" }],
  ],
  (state) => receiptPresentation(state),
);

export const unknownRelatedPartyStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof relatedPartyPresentation>
>(
  [
    ["pending", { label: "Pending", tone: "Caution", icon: "Dot" }],
    ["mystery_state", { label: "mystery_state", tone: "Neutral", icon: "Dot" }],
    ["constructor", { label: "constructor", tone: "Neutral", icon: "Dot" }],
    ["__proto__", { label: "__proto__", tone: "Neutral", icon: "Dot" }],
    ["toString", { label: "toString", tone: "Neutral", icon: "Dot" }],
  ],
  (state) => relatedPartyPresentation(state),
);
