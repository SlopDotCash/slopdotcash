import { writes as access } from "./access/tables.ts";
import { writes as accounts } from "./accounts/store/tables.ts";
import { writes as binding } from "./bindingConsent/tables.ts";
import { writes as blog } from "./blog/tables.ts";
import { writes as bluesky } from "./bluesky/tables.ts";
import { writes as slopbotEarlyAccess } from "./slopbotEarlyAccess/tables.ts";
import { writes as checkerOptIn } from "./checkerOptIn/tables.ts";
import { writes as identity } from "./identity/tables.ts";
import { writes as projects } from "./projects/tables.ts";
import { writes as recruiting } from "./recruiting/tables.ts";
import { writes as referrals } from "./referrals/tables.ts";
import { writes as repoRequests } from "./repoRequests/tables.ts";
import { writes as sponsors } from "./sponsors/tables.ts";
import { writes as submissionFee } from "./submissionFee/tables.ts";
import { writes as tangled } from "./tangled/tables.ts";
import { writes as walletSignIn } from "./walletSignIn/tables.ts";
import { writes as wallets } from "./wallets/tables.ts";

export const writes = [...accounts, ...projects, ...access, ...wallets, ...binding, ...referrals, ...repoRequests, ...submissionFee, ...identity, ...walletSignIn, ...bluesky, ...tangled, ...sponsors, ...recruiting, ...checkerOptIn, ...slopbotEarlyAccess, ...blog] as const;
