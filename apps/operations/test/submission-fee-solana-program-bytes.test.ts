// spec/operations/release.md, "The submission-fee Worker publishes only its reviewed private configuration, and live mode only with every contract and the resolver key"
import { describe, expect, it } from "vitest";
import type { Reviewed } from "../src/release/publish/config.vibe";
import { defaultSolanaReleaseTerms, submissionFeeFacts } from "../src/release/publish/submissionFee.vibe";

const citation = 'spec/operations/release.md, "The submission-fee Worker publishes only its reviewed private configuration, and live mode only with every contract and the resolver key"';

const privateDb = {
  binding: "SUBMISSION_FEE_DB",
  database_name: "slop-private",
  database_id: "00000000-0000-0000-0000-000000000001",
};

const siteReviewed: Reviewed = {
  path: "apps/app/wrangler/pages.production.jsonc",
  app: "app",
  worker: "slop-pages",
  template: false,
  environment: "Production",
  file: {
    name: "slop-pages",
    d1_databases: [privateDb],
  },
  raw: {},
};

const feeReviewed: Reviewed = {
  path: "apps/fees/wrangler/submissionFee.production.jsonc",
  app: "fees",
  worker: "slop-submission-fee",
  template: false,
  environment: "Production",
  file: {
    name: "slop-submission-fee",
    workers_dev: false,
    preview_urls: false,
    triggers: { crons: ["* * * * *", "*/15 * * * *"] },
    d1_databases: [privateDb],
    vars: {
      SUBMISSION_FEE_MODE: "live",
      SUBMISSION_FEE_MAX_NATIVE_PER_TX_WEI: "1000000000000000",
      SUBMISSION_FEE_MAX_NATIVE_PER_DAY_WEI: "10000000000000000",
      SUBMISSION_FEE_SOLANA_MODE: "live",
      SUBMISSION_FEE_SOLANA_MAX_LAMPORTS_PER_TX: "100000",
      SUBMISSION_FEE_SOLANA_MAX_LAMPORTS_PER_DAY: "1000000",
    },
  },
  raw: {},
};

describe("Submission fee release Solana program id byte-length validation", () => {
  it(`refuses non-32-byte base58 Solana program ids in submissionFeeFacts (${citation})`, () => {
    for (const badProgramId of ["2".repeat(32), "1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`]) {
      const facts = submissionFeeFacts(feeReviewed, siteReviewed, [], {
        solana: { switchedOn: true, programId: badProgramId, startSlot: 474211652 },
        checkSecrets: false,
      });
      expect(facts.settingsIssue).toBe("Submission fee Solana mode needs the program id and its start slot");
      expect(facts.config.mode).toBe("FeeUnknown");
    }
  });

  it(`accepts exact 32-byte Solana program ids in submissionFeeFacts (${citation})`, () => {
    for (const validProgramId of [defaultSolanaReleaseTerms.programId, "1".repeat(32), "z".repeat(43)]) {
      const facts = submissionFeeFacts(feeReviewed, siteReviewed, [], {
        solana: { switchedOn: true, programId: validProgramId, startSlot: 474211652 },
        checkSecrets: false,
      });
      expect(facts.settingsIssue).toBeUndefined();
      expect(facts.config.mode).toBe("FeeLive");
    }
  });
});
