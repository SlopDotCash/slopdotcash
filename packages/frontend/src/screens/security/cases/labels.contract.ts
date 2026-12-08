import { vectors } from "../../../kernels/vectors.ts";
import { receiptPresentation, relatedPartyPresentation } from "./labels.ts";

export const unknownReceiptStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof receiptPresentation>
>(
  [
    ["pending", { label: "Pending", tone: "Neutral" }],
    ["mystery_state", { label: "mystery_state", tone: "Neutral" }],
    ["constructor", { label: "constructor", tone: "Neutral" }],
    ["__proto__", { label: "__proto__", tone: "Neutral" }],
    ["toString", { label: "toString", tone: "Neutral" }],
  ],
  (state) => receiptPresentation(state),
);

export const unknownRelatedPartyStatesShowTheirOwnName = vectors<
  string,
  ReturnType<typeof relatedPartyPresentation>
>(
  [
    ["pending", { label: "Pending", tone: "Neutral" }],
    ["mystery_state", { label: "mystery_state", tone: "Neutral" }],
    ["constructor", { label: "constructor", tone: "Neutral" }],
    ["__proto__", { label: "__proto__", tone: "Neutral" }],
    ["toString", { label: "toString", tone: "Neutral" }],
  ],
  (state) => relatedPartyPresentation(state),
);
