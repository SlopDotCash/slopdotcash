// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"; spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"; spec/backend/projects.md, "An honor-system promise is the owner's opt-in on a positive monthly pool and changes no amount or payment"; spec/backend/projects.md, "Automatic-closure consent changes only by an owner revision or an administrator exception"; spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"; spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"; spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"; spec/backend/closureConsent.md, "A saved edit records an explicit No only after an explicit Yes"; spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces"; spec/backend/intakeCap.md, "A recent count at or above the cap of an active project pauses it"; spec/backend/projects.md, "The maintainer share is an owner setting whose history only the server writes"; spec/backend/projects.md, "A current repository administrator moves the integration branch with a committed declaration"; spec/backend/submissionFeeSettings.md, "Submission fee settings are exact, bounded and off unless enabled with a valid amount"; spec/backend/evaluationOptIn.md, "The settings control shows only the saved Yes and saves the owner's choice"; spec/backend/projects.md, "An external prize keeps its event window and founder, and its pledge only rises once the event starts"
import { vectors } from "../../../kernels/vectors.ts";
import { branchChoices, configured, manifest, promised, promiseRows, revokedRows, settingsRows, stored } from "./fixtures.ts";
import type { PendingRepository } from "./manifest.schema.ts";
import { afterPublish, type Edit, effectOf, feeAmountOf, initialDraft, primaryRepository, managedOf, pendingRepositories, pendingText, restoredEdit, reviewOf, type UpdateField, untouched, withField } from "./revision.ts";

const now = new Date("2026-11-17T12:00:00.000Z");
const revision = 2;
const docs: PendingRepository = {
  entry: { id: "octo-org/engine-docs", displayName: "octo-org/engine-docs", githubUrl: "https://github.com/octo-org/engine-docs", description: "Documentation for the engine project.", integrationBranch: "main", githubId: "4242", nodeId: "R_kgDOdocs" },
  ownDescription: false,
};
const edited = (fields: Partial<Record<UpdateField, string>>, base: Record<string, unknown> = manifest): ReturnType<typeof reviewOf> | undefined => {
  const managed = managedOf(revision, base);
  return managed && reviewOf(managed, { fields, baseRevision: revision }, now);
};

export const closureConsentChangesOnlyByTheOwnersExplicitChoice = vectors<readonly [Partial<Record<UpdateField, string>>, boolean], unknown>(
  [
    [[{ automaticClosure: "false" }, true], { automaticClosure: false }],
    [[{ headline: "A faster engine for building open things." }, false], null],
    [[{ automaticClosure: "true" }, false], { automaticClosure: true }],
  ],
  ([fields, saved]) => {
    const { slopbot: _slopbot, ...withoutConsent } = manifest;
    return edited(fields, saved ? manifest : withoutConsent)?.next.slopbot ?? null;
  },
);

export const closureScopeDefaultsToSlopOnlyAndResetsWhenClosureTurnsOff = vectors<readonly [Partial<Record<UpdateField, string>>, Record<string, unknown>], readonly [unknown, string | undefined]>(
  [
    [[{}, manifest], [undefined, undefined]],
    [[{ closureScope: "all_prs" }, manifest], ["all_prs", "All pull requests"]],
    [[{ automaticClosure: "false", closureScope: "all_prs" }, { ...manifest, slopbot: { automaticClosure: true, closureScope: "all_prs" } }], [undefined, "slop.cash PRs only"]],
  ],
  ([fields, base]) => {
    const review = edited(fields, base);
    const slopbot = review?.next.slopbot as { closureScope?: unknown } | undefined;
    const row = review?.rows.find((entry) => entry.field === "closureScope");
    return [slopbot?.closureScope, row?.proposed] as const;
  },
);

export const evaluationRunsShowOnlyTheSavedYesAndChangeByTheOwnersChoice = vectors<readonly [Partial<Record<UpdateField, string>>, boolean | undefined], readonly [string, unknown]>(
  [
    [[{ headline: "A faster engine for building open things." }, undefined], ["false", "absent"]],
    [[{ evaluationRuns: "false" }, undefined], ["false", "absent"]],
    [[{ evaluationRuns: "true" }, undefined], ["false", true]],
    [[{ headline: "A faster engine for building open things." }, true], ["true", true]],
    [[{ evaluationRuns: "false" }, true], ["true", false]],
    [[{ headline: "A faster engine for building open things." }, false], ["false", false]],
    [[{ evaluationRuns: "true" }, false], ["false", true]],
  ],
  ([fields, saved]) => {
    const base = saved === undefined ? manifest : { ...manifest, slopbot: { ...manifest.slopbot, evaluationRuns: saved } };
    const managed = managedOf(revision, base);
    const next = edited(fields, base)?.next.slopbot;
    return [managed ? initialDraft(managed.manifest).evaluationRuns : "", typeof next === "object" && next !== null && "evaluationRuns" in next ? next.evaluationRuns : "absent"] as const;
  },
);

export const eachChangeIsClassedAndOnlyAFinancialOneSendsTheAmount = vectors<Partial<Record<UpdateField, string>>, readonly [ReadonlyArray<string>, ReadonlyArray<string>, ReadonlyArray<string>, string | null]>(
  [
    [{ headline: "A faster engine for building open things." }, [["headline"], [], [], null]],
    [{ repositories: pendingText([docs]) }, [[], ["repositories"], [], null]],
    [{ monthlyAmount: "2000" }, [[], [], ["reward"], "2000"]],
    [{}, [[], [], [], null]],
  ],
  (fields) => {
    const review = edited(fields);
    return review ? ([review.changes.presentation, review.changes.executable, review.changes.financial, review.monthlyAmount] as const) : ([[], [], [], null] as const);
  },
);

const externalPrize = {
  ...manifest,
  reward: { kind: "external-prize-share", currency: null, chain: null, rewardStartAt: "2026-07-07T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 1000, unusedFunds: "not-applicable", fundingState: "external-opportunity", externalOpportunity: { name: "Prize", advertisedAmountDisplay: "$1,000", url: "https://example.org/" } },
};

export const anExternalPrizeProjectOpensForAnOwnerEdit = vectors<Partial<Record<UpdateField, string>>, readonly [ReadonlyArray<string>, ReadonlyArray<string>, ReadonlyArray<string>] | null>(
  [[{ headline: "A faster engine for building open things." }, [["headline"], [], []]]],
  (fields) => {
    const review = edited(fields, externalPrize);
    return review ? ([review.changes.presentation, review.changes.financial, Object.keys(review.errors)] as const) : null;
  },
);

export const anAppendedRepositoryCountsFromTheNextUtcMonth =vectors<string, unknown>(
  [[pendingText([docs]), "2026-12-01T00:00:00.000Z"]],
  (repositories) => {
    const listed = edited({ repositories })?.next.repositories;
    return Array.isArray(listed) ? (listed.at(-1) as { countsFrom?: string } | undefined)?.countsFrom : undefined;
  },
);

export const aSavedDraftIsStaleUnlessItsBaseIsTheCurrentRevision = vectors<string | null, readonly [boolean, number | null]>(
  [
    [null, [false, null]],
    ['{"headline":"A faster engine.","baseRevision":2}', [false, 2]],
    ['{"headline":"A faster engine.","baseRevision":1}', [true, 1]],
    ['{"headline":"A faster engine."}', [true, -1]],
    ["{broken", [false, null]],
  ],
  (text) => {
    const edit = restoredEdit(text);
    const managed = managedOf(revision, manifest);
    return [managed ? reviewOf(managed, edit, now).stale : false, edit.baseRevision] as const;
  },
);

export const onlyExactlyAddedRepositoriesSurviveTheSavedDraft = vectors<string, number>(
  [
    [pendingText([docs]), 1],
    [JSON.stringify([{ ...docs, entry: { ...docs.entry, displayName: "other" } }]), 0],
    [JSON.stringify([{ ...docs, entry: { ...docs.entry, extra: true } }]), 0],
    [JSON.stringify([docs, { ...docs, entry: { ...docs.entry, githubId: "01" } }]), 0],
    ["", 0],
  ],
  (text) => pendingRepositories(text).length,
);

export const editsMadeDuringAPublishSurviveItWithoutWhatWasPublished = vectors<boolean, Edit>(
  [
    [false, untouched],
    [true, { fields: { repositories: "", headline: "Edited while publishing." }, baseRevision: 3 }],
  ],
  (editedMeanwhile) => {
    const submitted = withField(untouched, "repositories", pendingText([docs]), revision);
    const latest = editedMeanwhile ? withField(submitted, "headline", "Edited while publishing.", revision) : submitted;
    return afterPublish(latest, submitted, ["octo-org/engine", "octo-org/engine-docs"], 3);
  },
);

const ready = { enabled: true, approvals: 2, maxChangedLines: 300, maxChangedFiles: 12, protectedPaths: ["docs/legal/"] };
const withReady = { ...manifest, slopbot: { automaticClosure: true, readyLabel: ready } };
const rowOf = (fields: Partial<Record<UpdateField, string>>, label: string, base: Record<string, unknown> = manifest) => edited(fields, base)?.rows.find((row) => row.label === label);

export const theFormOpensOnTheSavedLinksAndReadyLabelElseItsDefaults = vectors<Record<string, unknown>, readonly [string, string, string, string, string, string, string]>(
  [
    [manifest, ["https://ntwrk.party", "", "false", "1", "400", "20", ""]],
    [{ ...manifest, links: { ...manifest.links, x: "https://x.com/elizaOS" } }, ["https://ntwrk.party", "@elizaOS", "false", "1", "400", "20", ""]],
    [withReady, ["https://ntwrk.party", "", "true", "2", "300", "12", "docs/legal/"]],
    [{ ...withReady, slopbot: { readyLabel: { ...ready, enabled: false } } }, ["https://ntwrk.party", "", "false", "2", "300", "12", "docs/legal/"]],
    [{ ...withReady, slopbot: { automaticClosure: true, readyLabel: { ...ready, approvals: 99 } } }, ["https://ntwrk.party", "", "false", "1", "400", "20", ""]],
  ],
  (base) => {
    const value = managedOf(revision, base);
    const draft = value && initialDraft(value.manifest);
    return draft ? ([draft.website, draft.x, draft.readyLabel, draft.readyApprovals, draft.readyMaxLines, draft.readyMaxFiles, draft.readyProtectedPaths] as const) : (["", "", "", "", "", "", ""] as const);
  },
);

export const anInvalidLinkShowsItsErrorAndKeepsThePublishedOne = vectors<Partial<Record<UpdateField, string>>, readonly [unknown, string | undefined, string | undefined]>(
  [
    [{ website: "example.org", x: "@elizaOS" }, [{ repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues", website: "https://example.org", x: "https://x.com/elizaOS" }, undefined, undefined]],
    [{ website: "", x: "" }, [{ repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues" }, undefined, undefined]],
    [
      { website: "http://example.org", x: "@not a handle" },
      [{ repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues", website: "https://ntwrk.party" }, "Use an https:// address.", "Enter an X handle such as @slopcash, or its x.com link."],
    ],
    [
      { website: `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}.org/docs`, x: "" },
      [{ repository: "https://github.com/octo-org/engine", issues: "https://github.com/octo-org/engine/issues", website: "https://ntwrk.party" }, "Enter an https:// address of at most 500 characters, without a #section.", undefined],
    ],
  ],
  (fields) => {
    const review = edited(fields);
    return [review?.next.links, review?.errors.website, review?.errors.x] as const;
  },
);

export const aWebsiteHostnameAtMost253CharactersIsSavedThroughTheUpdate = vectors<Partial<Record<UpdateField, string>>, readonly [string | undefined, unknown, unknown]>(
  [
    [
      { website: `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.org` },
      [undefined, `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.org`, { field: "website", label: "Website", current: "https://ntwrk.party", proposed: `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.org` }],
    ],
    [
      { website: `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}.org` },
      ["Enter an https:// address of at most 500 characters, without a #section.", "https://ntwrk.party", undefined],
    ],
  ],
  (fields) => {
    const review = edited(fields);
    return [review?.errors.website, (review?.next.links as { website?: unknown } | undefined)?.website, review?.rows.find((row) => row.field === "website")] as const;
  },
);

export const theReviewNamesTheWebsiteXAccountAndReadyLabelChanges = vectors<readonly [Partial<Record<UpdateField, string>>, string, Record<string, unknown>], unknown>(
  [
    [[{ website: "" }, "Website", manifest], { field: "website", label: "Website", current: "https://ntwrk.party", proposed: "None" }],
    [[{ x: "@elizaOS" }, "X account", manifest], { field: "x", label: "X account", current: "None", proposed: "https://x.com/elizaOS" }],
    [[{ readyLabel: "true" }, "Slopbot ready label", manifest], { field: "readyLabel", label: "Slopbot ready label", current: "Off", proposed: "On: 1 approval, at most 400 lines in 20 files" }],
    [[{ readyLabel: "false" }, "Slopbot ready label", withReady], { field: "readyLabel", label: "Slopbot ready label", current: "On: 2 approvals, at most 300 lines in 12 files, 1 extra protected path", proposed: "Off" }],
    [[{ headline: "A faster engine for building open things." }, "Slopbot ready label", withReady], undefined],
  ],
  ([fields, label, base]) => rowOf(fields, label, base),
);

export const turningTheReadyLabelOffKeepsItsSavedNumbers = vectors<readonly [Partial<Record<UpdateField, string>>, Record<string, unknown>], unknown>(
  [
    [[{ readyLabel: "false" }, withReady], { automaticClosure: true, readyLabel: { ...ready, enabled: false } }],
    [[{ readyLabel: "true", readyApprovals: "3", readyProtectedPaths: " *.sql \n\n*.sql\ndocs/legal/" }, manifest], { automaticClosure: true, readyLabel: { enabled: true, approvals: 3, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: ["*.sql", "docs/legal/"] } }],
    [[{ readyLabel: "false" }, manifest], { automaticClosure: true }],
    [[{ readyLabel: "true" }, { ...manifest, slopbot: undefined }], { readyLabel: { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: [] } }],
  ],
  ([fields, base]) => edited(fields, base)?.next.slopbot,
);

export const anOutOfRangeReadyLabelShowsItsBoundsAndKeepsTheSavedSetting = vectors<Partial<Record<UpdateField, string>>, readonly [unknown, ReadonlyArray<string>]>(
  [
    [{ readyApprovals: "0" }, [ready, ["Enter a whole number from 1 to 10."]]],
    [{ readyMaxLines: "5001", readyMaxFiles: "1.5" }, [ready, ["Enter a whole number from 1 to 5000.", "Enter a whole number from 1 to 300."]]],
    [{ readyProtectedPaths: "/etc" }, [ready, ["/etc: Write the path relative to the repository root."]]],
    [{ readyProtectedPaths: Array.from({ length: 51 }, (_, index) => `p${index}/`).join("\n") }, [ready, ["List at most 50 paths."]]],
    [{ readyLabel: "false", readyApprovals: "0" }, [{ ...ready, enabled: false }, []]],
  ],
  (fields) => {
    const review = edited(fields, withReady);
    const slopbot = review?.next.slopbot as { readyLabel?: unknown } | undefined;
    return [slopbot?.readyLabel, Object.entries(review?.errors ?? {}).filter(([field]) => field.startsWith("ready")).map(([, message]) => message)] as const;
  },
);

const { slopbot: _consent, ...unconsented } = manifest;

export const oneRevisionCarriesConsentThePromiseAndOtherEdits = vectors<readonly [Partial<Record<UpdateField, string>>, Record<string, unknown>], readonly [unknown, unknown, ReadonlyArray<string>, unknown]>(
  [
    [[{ automaticClosure: "true", honorSystem: "true", headline: "A faster engine for building open things." }, unconsented], [{ automaticClosure: true }, true, ["headline", "reward", "slopbot"], promiseRows]],
    [[{ automaticClosure: "false", honorSystem: "false" }, promised], [{ automaticClosure: false }, undefined, ["reward", "slopbot"], revokedRows]],
    [[{}, promised], [{ automaticClosure: true }, true, [], []]],
  ],
  ([fields, base]) => {
    const review = edited(fields, base);
    const reward = review?.next.reward as { honorSystem?: unknown } | undefined;
    const changed = review ? [...review.changes.presentation, ...review.changes.executable, ...review.changes.financial, ...review.changes.restricted].sort() : [];
    return [review?.next.slopbot, reward?.honorSystem, changed, review?.rows] as const;
  },
);

export const leavingTheMonthlyPoolClearsThePromise = vectors<readonly [Record<string, unknown>, string], readonly [string, unknown]>(
  [
    [[promised, "monthly"], ["true", true]],
    [[promised, "none"], ["false", undefined]],
    [[manifest, "monthly"], ["false", undefined]],
  ],
  ([base, mode]) => {
    const managed = managedOf(revision, base);
    if (!managed) return ["", undefined] as const;
    const review = reviewOf(managed, withField(untouched, "fundingMode", mode, revision), now);
    return [review.value.honorSystem, (review.next.reward as { honorSystem?: unknown }).honorSystem] as const;
  },
);

const release = branchChoices[0];

export const theFeeAmountIsAtMostTwoPlacesInsideItsRange = vectors<string, unknown>(
  [
    ["", { kind: "amount", minor: "2000000" }],
    ["$", { kind: "invalid", error: "Enter an amount from 1 to 10, with at most two decimal places." }],
    ["$2.50", { kind: "amount", minor: "2500000" }],
    ["10", { kind: "amount", minor: "10000000" }],
    ["0.99", { kind: "invalid", error: "Enter an amount from 1 to 10, with at most two decimal places." }],
    ["2.505", { kind: "invalid", error: "Enter an amount from 1 to 10, with at most two decimal places." }],
  ],
  feeAmountOf,
);

export const theSettingsReadAsPublishedAndAnInvalidEntryKeepsThePublishedValue = vectors<readonly [Partial<Record<UpdateField, string>>, Record<string, unknown>], readonly [unknown, unknown, unknown, ReadonlyArray<string>]>(
  [
    [[{}, configured], [configured.slopbot, configured.security, 1000, []]],
    [[{ intakeCap: "0", maintainerShare: "31", submissionFeeAmount: "11" }, configured], [configured.slopbot, configured.security, 1000, ["Enter a whole number from 1 to 500, or leave it empty.", "Enter an amount from 1 to 10, with at most two decimal places.", "Enter a whole number from 0 to 30, or leave it empty."]]],
    [[{ intakeCap: "", maintainerShare: "0%", submissionFee: "false", wantedIssues: "false", reportDeposit: "true" }, configured], [{ automaticClosure: true, submissionFee: { enabled: false, amountMinor: "2500000" } }, { reportDeposit: true }, undefined, []]],
    [[{ maintainerShare: "%" }, configured], [configured.slopbot, configured.security, 1000, ["Enter a whole number from 0 to 30, or leave it empty."]]],
    [[{ reportDeposit: "true" }, manifest], [{ automaticClosure: true }, undefined, undefined, []]],
  ],
  ([fields, base]) => {
    const review = edited(fields, base);
    return [review?.next.slopbot, review?.next.security, (review?.next.reward as { maintainerShare?: unknown } | undefined)?.maintainerShare, Object.entries(review?.errors ?? {}).filter(([field]) => ["intakeCap", "submissionFeeAmount", "maintainerShare"].includes(field)).map(([, message]) => message)] as const;
  },
);

export const aSavedFractionalShareKeepsAnUnrelatedEditPublishable = vectors<readonly [number, string], readonly [unknown, ReadonlyArray<string>, unknown]>(
  [
    [[1000, "A faster engine for building open things."], [1000, [], "A faster engine for building open things."]],
    [[1250, "A faster engine for building open things."], [1250, [], "A faster engine for building open things."]],
  ],
  ([share, headline]) => {
    const base = { ...configured, reward: { ...configured.reward, maintainerShare: share } };
    const review = edited({ headline }, base);
    return [(review?.next.reward as { maintainerShare?: unknown } | undefined)?.maintainerShare, Object.keys(review?.errors ?? {}), review?.next.headline] as const;
  },
);

export const aSavedSubCentFeeKeepsAnUnrelatedEditPublishable = vectors<readonly [string, string], readonly [unknown, ReadonlyArray<string>, unknown]>(
  [
    [["1000001", "A faster engine for building open things."], [{ ...configured.slopbot, submissionFee: { enabled: true, amountMinor: "1000001" } }, [], "A faster engine for building open things."]],
    [["9999999", "A faster engine for building open things."], [{ ...configured.slopbot, submissionFee: { enabled: true, amountMinor: "9999999" } }, [], "A faster engine for building open things."]],
  ],
  ([minor, headline]) => {
    const base = { ...configured, slopbot: { ...configured.slopbot, submissionFee: { enabled: true, amountMinor: minor } } };
    const review = edited({ headline }, base);
    return [review?.next.slopbot, Object.keys(review?.errors ?? {}), review?.next.headline] as const;
  },
);

export const theFixedFeeKeepsItsShapeAndAnOlderFeeIsNeverMoved = vectors<readonly [Partial<Record<UpdateField, string>>, Record<string, unknown>], readonly [unknown, boolean | undefined, string | undefined]>(
  [
    [[{ headline: "A faster engine for building open things." }, { enabled: true }], [{ enabled: true }, false, undefined]],
    [[{ feeAsks: "everyone" }, { enabled: true }], [{ enabled: true }, false, undefined]],
    [[{ headline: "A faster engine for building open things." }, { enabled: true, flat: true }], [{ enabled: true, flat: true }, true, undefined]],
    [[{ feeAsks: "new" }, { enabled: true, flat: true }], [{ enabled: true, flat: true, asks: "new" }, true, "On: US$5, new contributors"]],
    [[{ submissionFeeAmount: "2.5", standingDeposits: "false", feeAsks: "everyone" }, { enabled: true, flat: true, asks: "new" }], [{ enabled: true, flat: true, asks: "everyone" }, true, "On: US$5, everyone outside the team"]],
    [[{ submissionFee: "false" }, { enabled: true, flat: true, asks: "new" }], [{ enabled: false, flat: true, asks: "new" }, true, "Off"]],
  ],
  ([fields, fee]) => {
    const review = edited(fields, { ...configured, slopbot: { ...configured.slopbot, submissionFee: fee } });
    return [(review?.next.slopbot as { submissionFee?: unknown } | undefined)?.submissionFee, review?.fixedFee, review?.rows.find((row) => row.field === "submissionFee" && row.current !== row.proposed)?.proposed] as const;
  },
);

export const theNewSettingsHaveTheirOwnRows = vectors<Partial<Record<UpdateField, string>>, unknown>(
  [[{ intakeCap: "40", submissionFee: "true", submissionFeeAmount: "2.5", wantedIssues: "true", reportDeposit: "false", maintainerShare: "10" }, settingsRows]],
  (fields) => edited(fields)?.rows.filter((row) => settingsRows.some(({ field }) => field === row.field)),
);

export const anIntegrationBranchChangeStandsAloneBesideTheContributionGuide = vectors<Partial<Record<UpdateField, string>>, readonly [string | undefined, unknown, boolean]>(
  [
    [{}, [undefined, { integrationBranch: release }, true]],
    [{ contributionGuide: "Read CONTRIBUTING.md first." }, [undefined, { integrationBranch: release, contribution: { ...manifest.contribution, contributionGuide: "Read CONTRIBUTING.md first." } }, true]],
    [{ headline: "A faster engine for building open things." }, ["Save the other settings before changing the integration branch.", { integrationBranch: release }, true]],
  ],
  (fields) => {
    const managed = managedOf(revision, manifest);
    const review = managed && reviewOf(managed, { fields, baseRevision: revision }, now, release);
    return [review?.errors.integrationBranch, review?.branchRequest, review?.changed ?? false] as const;
  },
);

export const thePrimaryRepositoryIsVerifiedByItsStoredIds = vectors<Record<string, unknown>, unknown>(
  [
    [manifest, stored],
    [{ ...manifest, authority: undefined }, undefined],
  ],
  (base) => {
    const managed = managedOf(revision, base);
    return managed && primaryRepository(managed.manifest);
  },
);

export const theShareStartsNextMonthAndTheDepositAndBranchAreLive = vectors<readonly [Parameters<typeof effectOf>[0], boolean], string>(
  [
    [["maintainerShare", true], "NextMonth"],
    [["reportDeposit", false], "LiveNow"],
    [["integrationBranch", false], "LiveNow"],
    [["submissionFee", false], "LiveNow"],
    [["website", false], "LiveNow"],
    [["x", false], "LiveNow"],
    [["approvedScope", false], "NeedsRescan"],
    [["founderPledge", false], "LiveNow"],
  ],
  ([field, cleared]) => effectOf(field, cleared),
);

const pledgedExternalPrize = {
  ...manifest,
  terms: {
    externalPrize: {
      organizer: "Partner Foundation",
      rulesUrl: "https://example.org/rules",
      rulesSha256: "a".repeat(64),
    },
  },
  reward: {
    kind: "external-prize-share",
    currency: null,
    chain: null,
    rewardStartAt: "2026-11-01T00:00:00.000Z",
    cycle: "calendar-month-utc",
    monthlyCapMinor: "0",
    monthlyCapDisplay: "$0 platform pool",
    committedMinor: "0",
    paymentMode: "disabled",
    feeBasisPoints: 1000,
    unusedFunds: "not-applicable",
    fundingState: "external-opportunity",
    externalOpportunity: {
      name: "Hackathon Prize",
      advertisedAmountDisplay: "$50,000",
      url: "https://example.org/rules",
      deadlineAt: "2026-12-01T00:00:00.000Z",
      founderPledge: { githubId: "42", basisPoints: 2000 },
    },
  },
};

export const externalPrizeFounderPledgeOnlyRisesAfterStart = vectors<
  readonly [string, string, string],
  readonly [string | undefined, number | undefined]
>(
  [
    [["30", "42", "2026-11-17T12:00:00.000Z"], [undefined, 3000]],
    [["10", "42", "2026-11-17T12:00:00.000Z"], ["The founder's pledge cannot be lowered once the event has started.", 2000]],
    [["10", "42", "2026-10-15T12:00:00.000Z"], [undefined, 1000]],
    [["30", "99", "2026-11-17T12:00:00.000Z"], ["Only the founder changes the founder's pledge.", 2000]],
  ],
  ([pledge, actor, at]) => {
    const managed = managedOf(revision, pledgedExternalPrize);
    const review = managed && reviewOf(managed, { fields: { founderPledge: pledge }, baseRevision: revision }, new Date(at), undefined, actor);
    const nextBps = ((review?.next.reward as { externalOpportunity?: { founderPledge?: { basisPoints?: number } } } | undefined)?.externalOpportunity?.founderPledge?.basisPoints);
    return [review?.errors.founderPledge, nextBps] as const;
  },
);
