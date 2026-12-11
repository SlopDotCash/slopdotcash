import { writes as disputes } from "./disputes/tables.ts";
import { writes as publication } from "./publication/tables.ts";
import { writes as rewardWeights } from "./rewardWeights/tables.ts";

export const writes = [...publication, ...disputes, ...rewardWeights] as const;
