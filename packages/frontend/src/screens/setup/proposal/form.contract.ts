// spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"; spec/backend/referralCodes.md, "A current reservation resolves through current open membership"; spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { emptyProposal, type Proposal } from "../../../flows/projects/proposal.ts";
import { privateBountyCriteria, privateBountyTesting } from "../../../flows/security/program.vibe";
import { vectors } from "../../../kernels/vectors.ts";
import { facts, filled, monthly, optedOut, promised } from "./fixtures.ts";
import { defaultCriteria, type Lookup, lookupKey, proposalErrors, restoredWizard, setupErrors, withFacts, withField, withLookup, withReferrer, withRepository } from "./form.ts";
import { draftManifest } from "./manifest.ts";

const now = "2026-11-17T12:00:00.000Z";
const saved = (proposal: Partial<Proposal>, step = 0, referrer: string | null = null) => JSON.stringify({ proposal, step, referrer });

export const aRestoredFormStartsUncheckedAndKeepsTheLinkReferrer = vectors<readonly [string | null, string], readonly [string, number, string | null]>(
  [
    [[null, ""], ["false", 0, null]],
    [[null, "?ref=octocat"], ["false", 0, "octocat"]],
    [[saved({ automaticClosure: "true" }, 2, "hubot"), ""], ["true", 2, "hubot"]],
    [[saved({ automaticClosure: "yes" }, 7, "not a login!"), "?ref=octocat"], ["yes", 0, "octocat"]],
    [["{broken", ""], ["false", 0, null]],
  ],
  ([text, search]) => {
    const wizard = restoredWizard(text, search);
    return [wizard.proposal.automaticClosure, wizard.step, wizard.referrer] as const;
  },
);

export const onlyAnExplicitYesOutsideABountyAsksForClosure = vectors<Proposal, boolean>(
  [
    [filled, false],
    [{ ...filled, automaticClosure: "true" }, true],
    [{ ...filled, automaticClosure: "yes" }, false],
    [{ ...filled, automaticClosure: "true", fundingMode: "bounty" }, false],
  ],
  (proposal) => (draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.slopbot as { automaticClosure?: unknown } | undefined)?.automaticClosure === true,
);

export const closureScopeDefaultsToSlopOnlyAndNeedsExplicitOptInWithConsent = vectors<Proposal, unknown>(
  [
    [filled, undefined],
    [{ ...filled, automaticClosure: "true" }, undefined],
    [{ ...filled, automaticClosure: "false", closureScope: "all_prs" }, undefined],
    [{ ...filled, automaticClosure: "true", closureScope: "all_prs" }, "all_prs"],
    [{ ...filled, automaticClosure: "true", closureScope: "all_prs", fundingMode: "bounty" }, undefined],
  ],
  (proposal) => (draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.slopbot as { closureScope?: unknown } | undefined)?.closureScope,
);

export const aNewListingAsksForTheFeeWantedIssuesAndDepositUnlessTurnedOff = vectors<Proposal, readonly [unknown, unknown]>(
  [
    [filled, [{ submissionFee: { enabled: true }, wantedIssues: true }, undefined]],
    [{ ...filled, automaticClosure: "true", wantedIssues: "false" }, [{ automaticClosure: true, submissionFee: { enabled: true } }, undefined]],
    [optedOut, [undefined, { reportDeposit: false }]],
    [{ ...filled, fundingMode: "bounty", automaticClosure: "true" }, [undefined, undefined]],
    [{ ...optedOut, fundingMode: "bounty" }, [undefined, { reportDeposit: false }]],
  ],
  (proposal) => {
    const { manifest } = draftManifest({ proposal, actor: undefined, valid: true, now });
    return [manifest.slopbot, manifest.security] as const;
  },
);

export const aStoredDraftWithoutTheNewSettingsReadsThemOn = vectors<string | null, readonly [string, string, string, string]>(
  [
    [null, ["false", "true", "true", "true"]],
    [saved({ automaticClosure: "true", name: "engine" }), ["true", "true", "true", "true"]],
    [saved({ submissionFee: "false", wantedIssues: "false", reportDeposit: "false" }), ["false", "false", "false", "false"]],
  ],
  (text) => {
    const { proposal } = restoredWizard(text, "");
    return [proposal.automaticClosure, proposal.submissionFee, proposal.wantedIssues, proposal.reportDeposit] as const;
  },
);

export const anotherRepositoryForgetsTheLastRepositoryFacts = vectors<readonly [string, string], readonly [string, string, string, number]>(
  [
    [["octo-org/engine", "OCTO-ORG/ENGINE"], ["octo-org/engine", facts.numericId, "octo-org", 0]],
    [["octo-org/engine", "octocat/hello-world"], ["octocat/hello-world", "", "", 1]],
  ],
  ([from, to]) => {
    const wizard = withRepository({ ...restoredWizard(saved(filled), ""), proposal: { ...filled, repository: from } }, to);
    return [wizard.proposal.repository, wizard.proposal.repositoryNumericId, wizard.proposal.stewardLogin, wizard.generation] as const;
  },
);

export const lookedUpFactsFillOnlyUntouchedText = vectors<readonly [string, string], readonly [string, string, string]>(
  [
    [["", ""], ["engine", facts.description ?? "", defaultCriteria]],
    [["My engine", "Custom headline text"], ["My engine", "Custom headline text", defaultCriteria]],
  ],
  ([name, headline]) => {
    const start = restoredWizard(saved({ repository: facts.repository, name, headline }), "");
    const key = lookupKey(start) ?? "";
    const { proposal } = withFacts(start, key, facts);
    return [proposal.name, proposal.headline, proposal.criteria] as const;
  },
);

export const thePrivateBountySwapsOnlyTheDefaultScopeAndTesting = vectors<readonly [string, string, string], readonly [string, string]>(
  [
    [[defaultCriteria, "", "bounty"], [privateBountyCriteria, privateBountyTesting]],
    [["Own criteria text", "npm test", "bounty"], ["Own criteria text", "npm test"]],
    [[privateBountyCriteria, privateBountyTesting, "monthly"], [defaultCriteria, ""]],
  ],
  ([criteria, requiredTests, mode]) => {
    const { proposal } = withField(restoredWizard(saved({ ...filled, criteria, requiredTests }), ""), "fundingMode", mode, facts);
    return [proposal.criteria, proposal.requiredTests] as const;
  },
);

export const setupNamesTheFieldToFix = vectors<Proposal, Readonly<Record<string, string>>>(
  [
    [
      { ...emptyProposal },
      { repository: "Choose a repository.", name: "Enter 2 to 80 characters.", headline: "Enter 8 to 120 characters.", goal: "Enter 24 to 600 characters.", criteria: "Enter 6 to 2000 characters." },
    ],
    [filled, {}],
    [{ ...filled, criteria: "🔧".repeat(3) }, { criteria: "Enter 6 to 2000 characters." }],
    [{ ...filled, criteria: "🔧".repeat(2000), maintainerNotes: "📝".repeat(2000) }, {}],
    [{ ...filled, maintainerNotes: "📝".repeat(2001) }, { maintainerNotes: "Enter 1 to 2000 characters." }],
    [monthly, {}],
    [{ ...monthly, monthlyPool: "0" }, { monthlyPool: "Enter a positive amount." }],
    [{ ...filled, fundingMode: "bounty", rewardKind: "native", monthlyPool: "0.000000000000000001" }, { monthlyPool: "Amount must split into whole token units." }],
    [{ ...filled, fundingMode: "monthly", monthlyPool: "10", rewardKind: "token", rewardAssetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", rewardAssetSymbol: "USDC" }, { rewardAssetAddress: "That address is the network stablecoin; choose USDC." }],
  ],
  (proposal) => ({ ...proposalErrors(proposal) }),
);

export const aShortHeadlineStillCarriesARepositoryDescription = vectors<Proposal, string>(
  [
    [filled, filled.headline],
    [{ ...filled, headline: "Fast engine" }, filled.goal],
    [{ ...filled, headline: " Fast engine " }, filled.goal],
  ],
  (proposal) => (draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.repositories as ReadonlyArray<{ description: string }>)[0]?.description ?? "",
);

export const branchesWaitForTheLookupOfTheSameRepository = vectors<readonly [string, boolean], string | undefined>(
  [
    [["main", true], undefined],
    [["gone", true], "Choose a repository branch."],
    [["main", false], "Wait for the repository branches to load."],
  ],
  ([branch, loaded]) => setupErrors({ ...filled, integrationBranch: branch }, loaded ? { state: "done", facts } : { state: "loading" }).integrationBranch,
);

export const aBranchNamedLikeAnObjectMemberHasNoCommitUntilLookedUp = vectors<string, string>(
  [
    ["main", facts.branchCommits.main ?? ""],
    ["constructor", ""],
    ["toString", ""],
  ],
  (branch) =>
    withField(restoredWizard(saved(filled), ""), "integrationBranch", branch, facts).proposal.sourceCommit,
);
export const eachVisitKeepsItsOwnLinkReferrer = vectors<readonly [string | null, string], string | null>(
  [
    [["hubot", "?ref=octocat"], "octocat"],
    [["hubot", ""], "hubot"],
    [["hubot", "?ref=not a login!"], "hubot"],
    [[null, "?ref=octocat"], "octocat"],
  ],
  ([referrer, search]) => withReferrer({ ...restoredWizard(null, ""), referrer }, search).referrer,
);

export const aLinkedRepositoryFillsOnlyAnEmptyForm = vectors<readonly [string | null, string], string>(
  [
    [[null, "?repo=octo/widgets"], "octo/widgets"],
    [[null, "?repo=https%3A%2F%2Fgithub.com%2Focto%2Fwidgets"], "octo/widgets"],
    [[null, "?repo=not%20a%20repository"], ""],
    [[null, ""], ""],
    [[saved({ repository: "hubot/kept" }), "?repo=octo/widgets"], "hubot/kept"],
  ],
  ([text, search]) => withReferrer(restoredWizard(text, search), search).proposal.repository,
);

export const anInvalidEarlierStepIsWhereTheFormStays = vectors<readonly [Proposal, Lookup], readonly [number, boolean]>(
  [
    [[filled, { state: "done", facts }], [2, false]],
    [[{ ...filled, name: "x" }, { state: "done", facts }], [0, true]],
    [[{ ...filled, integrationBranch: "gone" }, { state: "done", facts }], [0, true]],
    [[filled, { state: "error", message: "Repository could not load." }], [0, true]],
    [[{ ...monthly, monthlyPool: "0" }, { state: "done", facts }], [1, false]],
  ],
  ([proposal, lookup]) => {
    const opened = restoredWizard(saved(proposal, 2), "");
    const key = lookupKey(opened) ?? "";
    const settled = withLookup(opened, key, lookup);
    return [settled.step, settled.attempted[0]] as const;
  },
);

export const newProjectLinksAddOnlyAValidWebsiteAndXAccount = vectors<Proposal, unknown>(
  [
    [filled, { repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues" }],
    [
      { ...filled, website: "ntwrk.party", x: "@elizaOS" },
      { repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues", website: "https://ntwrk.party", x: "https://x.com/elizaOS" },
    ],
    [{ ...filled, website: "http://ntwrk.party", x: "@not a handle" }, { repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues" }],
  ],
  (proposal) => draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.links,
);

export const theProjectStepRefusesAnInvalidWebsiteOrXAccount = vectors<Proposal, readonly [string | undefined, string | undefined]>(
  [
    [{ ...filled, website: "ntwrk.party", x: "@elizaOS" }, [undefined, undefined]],
    [{ ...filled, website: "http://ntwrk.party", x: "@not a handle" }, ["Use an https:// address.", "Enter an X handle such as @slopcash, or its x.com link."]],
  ],
  (proposal) => {
    const errors = proposalErrors(proposal);
    return [errors.website, errors.x] as const;
  },
);

export const thePromiseStartsOffAndIsPublishedOnlyOnAChosenMonthlyPool = vectors<readonly [string | null, Partial<Proposal>], readonly [string, unknown]>(
  [
    [[null, {}], ["false", undefined]],
    [[saved({ fundingMode: "monthly", monthlyPool: "1500" }), {}], ["false", undefined]],
    [[saved(promised), {}], ["true", true]],
    [[saved(promised), { fundingMode: "none" }], ["false", undefined]],
    [[saved(promised), { fundingMode: "bounty" }], ["false", undefined]],
  ],
  ([text, change]) => {
    const restored = restoredWizard(text, "");
    const wizard = change.fundingMode === undefined ? restored : withField(restored, "fundingMode", change.fundingMode, facts);
    const reward = draftManifest({ proposal: wizard.proposal, actor: undefined, valid: true, now }).manifest.reward as { honorSystem?: unknown };
    return [wizard.proposal.honorSystem, reward.honorSystem] as const;
  },
);

const externalPrizeProposal: Proposal = {
  ...filled,
  fundingMode: "external-prize",
  prizeName: "Partner Hackathon 2027",
  prizeOrganizer: "Partner Foundation",
  prizeAmountDisplay: "$50,000",
  prizeRulesUrl: "https://example.org/hackathon-rules",
  prizeRulesSha256: "a".repeat(64),
  prizeStartAt: "2026-12-01T00:00",
  prizeDeadlineAt: "2026-12-15T00:00",
  prizeFounderPledge: "25",
};

export const externalPrizeProposalValidatesWindowRulesAndPledge = vectors<Proposal, Readonly<Record<string, string>>>(
  [
    [externalPrizeProposal, {}],
    [{ ...externalPrizeProposal, prizeStartAt: "2026-11-17T12:00" }, { prizeStartAt: "Event start must be in the future." }],
    [{ ...externalPrizeProposal, prizeDeadlineAt: "2026-12-01T00:00" }, { prizeDeadlineAt: "Deadline must be after the event start." }],
    [{ ...externalPrizeProposal, prizeRulesSha256: "not-hex" }, { prizeRulesSha256: "Enter a 64-character SHA-256." }],
    [{ ...externalPrizeProposal, prizeRulesUrl: "https:example.org/hackathon-rules" }, { prizeRulesUrl: "Enter an https URL." }],
    [{ ...externalPrizeProposal, prizeRulesUrl: "https:///example.org/hackathon-rules" }, { prizeRulesUrl: "Enter an https URL." }],
    [{ ...externalPrizeProposal, prizeFounderPledge: "0" }, { prizeFounderPledge: "Enter a percentage from 0.01 to 100." }],
  ],
  (proposal) => ({ ...proposalErrors(proposal, Date.parse(now)) }),
);

export const externalPrizeDraftManifestRecordsTermsAndFounderPledge = vectors<Proposal, unknown>(
  [
    [
      externalPrizeProposal,
      {
        kind: "external-prize-share",
        rewardStartAt: "2026-12-01T00:00:00.000Z",
        deadlineAt: "2026-12-15T00:00:00.000Z",
        founderPledge: { githubId: "99", basisPoints: 2500 },
        organizer: "Partner Foundation",
        rulesSha256: "a".repeat(64),
      },
    ],
  ],
  (proposal) => {
    const { manifest } = draftManifest({ proposal, actor: { githubId: "99", githubLogin: "founder" }, valid: true, now });
    const reward = manifest.reward as { kind?: unknown; rewardStartAt?: unknown; externalOpportunity?: { deadlineAt?: unknown; founderPledge?: unknown } };
    const terms = manifest.terms as { externalPrize?: { organizer?: unknown; rulesSha256?: unknown } };
    return {
      kind: reward.kind,
      rewardStartAt: reward.rewardStartAt,
      deadlineAt: reward.externalOpportunity?.deadlineAt,
      founderPledge: reward.externalOpportunity?.founderPledge,
      organizer: terms.externalPrize?.organizer,
      rulesSha256: terms.externalPrize?.rulesSha256,
    };
  },
);

const nameAtLimit = "The Open-source engine for maintainers, kept small, tested, and documented well!";

export const theNameIsCarriedTrimmedIntoTheManifestName = vectors<Proposal, readonly [unknown, string | undefined]>(
  [
    [filled, [filled.name, undefined]],
    [{ ...filled, name: `${nameAtLimit} ` }, [nameAtLimit, undefined]],
    [{ ...filled, name: `  ${nameAtLimit}  ` }, [nameAtLimit, undefined]],
    [{ ...filled, name: "" }, ["New project", "Enter 2 to 80 characters."]],
  ],
  (proposal) => [draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.name, proposalErrors(proposal).name] as const,
);

const headlineAtLimit = "Small, tested open-source tools for maintainers and contributors. ".repeat(3).slice(0, 120);
const goalAtLimit = "Build a fast, tested open-source engine for maintainers. ".repeat(20).slice(0, 600);

export const theHeadlineAndGoalAreCarriedTrimmedIntoTheManifest = vectors<Proposal, readonly [unknown, unknown, string | undefined, string | undefined]>(
  [
    [filled, [filled.headline, filled.goal, undefined, undefined]],
    [{ ...filled, headline: `${headlineAtLimit} `, goal: `${goalAtLimit}\n` }, [headlineAtLimit, goalAtLimit, undefined, undefined]],
    [{ ...filled, headline: `  ${headlineAtLimit}  `, goal: `  ${goalAtLimit}  ` }, [headlineAtLimit, goalAtLimit, undefined, undefined]],
  ],
  (proposal) => {
    const { manifest } = draftManifest({ proposal, actor: undefined, valid: true, now });
    const errors = proposalErrors(proposal);
    return [manifest.headline, manifest.description, errors.headline, errors.goal] as const;
  },
);

const legalTermsProposal: Proposal = {
  ...filled,
  copyrightModel: "sponsor-owned",
  legalHolder: "Acme Holdings",
  inboundMode: "cla",
  inboundTermsUrl: `https://github.com/${filled.repository}/blob/${filled.sourceCommit}/CLA.md`,
  inboundCommit: filled.sourceCommit,
  inboundDigest: "a".repeat(64),
  inboundVersion: "v1",
  inboundAcceptance: "Signed CLA",
  assignmentAssignee: "Acme Holdings",
  assignmentUrl: "https://example.org/assignment",
  assignmentDigest: "b".repeat(64),
  assignmentVersion: "v1",
  assignmentSignedAt: "2026-11-01T00:00:00.000Z",
};

export const legalTermsAreCarriedTrimmedIntoTheManifest = vectors<Proposal, readonly [unknown, unknown, unknown, unknown, unknown, unknown, unknown]>(
  [
    [legalTermsProposal, ["Acme Holdings", legalTermsProposal.inboundTermsUrl, "v1", "Signed CLA", "Acme Holdings", "https://example.org/assignment", "v1"]],
    [
      { ...legalTermsProposal, legalHolder: `${"h".repeat(240)} `, inboundVersion: `${"v".repeat(80)} `, inboundAcceptance: `${"a".repeat(240)} `, assignmentAssignee: `${"a".repeat(240)} `, assignmentVersion: `${"v".repeat(80)} ` },
      ["h".repeat(240), legalTermsProposal.inboundTermsUrl, "v".repeat(80), "a".repeat(240), "a".repeat(240), "https://example.org/assignment", "v".repeat(80)],
    ],
    [{ ...legalTermsProposal, legalHolder: " Acme Holdings " }, ["Acme Holdings", legalTermsProposal.inboundTermsUrl, "v1", "Signed CLA", "Acme Holdings", "https://example.org/assignment", "v1"]],
    [
      { ...legalTermsProposal, inboundTermsUrl: ` ${legalTermsProposal.inboundTermsUrl}`, assignmentUrl: " https://example.org/assignment " },
      ["Acme Holdings", legalTermsProposal.inboundTermsUrl, "v1", "Signed CLA", "Acme Holdings", "https://example.org/assignment", "v1"],
    ],
  ],
  (proposal) => {
    const terms = draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.terms as {
      copyright: { claimedLegalHolder: unknown };
      inbound: { termsUrl: unknown; version: unknown; acceptance: unknown };
      assignment: { assignee: unknown; instrumentUrl: unknown; version: unknown } | null;
    };
    return [terms.copyright.claimedLegalHolder, terms.inbound.termsUrl, terms.inbound.version, terms.inbound.acceptance, terms.assignment?.assignee, terms.assignment?.instrumentUrl, terms.assignment?.version] as const;
  },
);

export const legalHexValuesAreReadInEitherCaseAndCarriedLowercase = vectors<Proposal, readonly [unknown, unknown, unknown, unknown, unknown, unknown, unknown]>(
  [
    [legalTermsProposal, [undefined, undefined, undefined, undefined, legalTermsProposal.inboundCommit, "a".repeat(64), "b".repeat(64)]],
    [
      { ...legalTermsProposal, inboundCommit: ` ${legalTermsProposal.inboundCommit.toUpperCase()} `, inboundDigest: ` ${"A".repeat(64)} `, assignmentDigest: "B".repeat(64) },
      [undefined, undefined, undefined, undefined, legalTermsProposal.inboundCommit, "a".repeat(64), "b".repeat(64)],
    ],
  ],
  (proposal) => {
    const errors = proposalErrors(proposal);
    const terms = draftManifest({ proposal, actor: undefined, valid: true, now }).manifest.terms as {
      inbound: { commitSha: unknown; fileSha256: unknown };
      assignment: { fileSha256: unknown } | null;
    };
    return [errors.inboundCommit, errors.inboundDigest, errors.assignmentDigest, errors.inboundTermsUrl, terms.inbound.commitSha, terms.inbound.fileSha256, terms.assignment?.fileSha256] as const;
  },
);
