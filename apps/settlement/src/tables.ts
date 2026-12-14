import { writes as deposits } from "./deposits/tables.ts";
import { writes as direct } from "./direct/tables.ts";
import { writes as directTransfers } from "./directTransfers/tables.ts";
import { writes as identityHold } from "./identityHold/tables.ts";
import { writes as invoices } from "./invoices/tables.ts";
import { writes as monthly } from "./monthly/tables.ts";
import { writes as payments } from "./payments/tables.ts";
import { writes as prizes } from "./prizes/tables.ts";
import { writes as publicRecords } from "./public/tables.ts";
import { writes as referrals } from "./referrals/tables.ts";
import { writes as reviewFund } from "./reviewFund/tables.ts";
import { writes as scan } from "./scan/tables.ts";
import { writes as securityScope } from "./securityScope/tables.ts";
import { writes as slopDistribution } from "./slopDistribution/tables.ts";
import { writes as vault } from "./vault/tables.ts";

export const writes = [...vault, ...scan, ...payments, ...monthly, ...direct, ...directTransfers, ...securityScope, ...referrals, ...reviewFund, ...identityHold, ...invoices, ...deposits, ...publicRecords, ...prizes, ...slopDistribution] as const;
