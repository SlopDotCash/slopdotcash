// Realistic Slop domain fixtures aligned with spec/**/*.md (in-memory only; zero web storage).
window.SLOP_DATA = {
  campaigns: {
    Contributor: {
      lead: "MAKE MONEY",
      accessibleHeading: "MAKE MONEY SHIPPING OPEN SOURCE.",
      actions: ["SHIPPING OPEN SOURCE.", "SECURING THE WEB.", "HACKING THE PLANET.", "BUILDING AGI."],
      skillPath: "/contribute/SKILL.md",
    },
    Maintainer: {
      lead: "SHIP FASTER.",
      accessibleHeading: "SHIP FASTER. WITH CONTRIBUTORS.",
      actions: ["WITH CONTRIBUTORS."],
      skillPath: "/maintain/SKILL.md",
    },
  },

  agentShortcuts: [
    { agent: "Claude Code", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Codex", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Cursor", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Antigravity", target: "AppScheme", payload: "PromptPayload" },
    { agent: "OpenClaw", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Hermes Agent", target: "AppScheme", payload: "SkillPayload" },
    { agent: "GitHub Copilot", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Grok Bot", target: "AppScheme", payload: "PromptPayload" },
    { agent: "Meta Muse", target: "DesktopHandoff", payload: "LaunchOnly" },
    { agent: "OpenCode", target: "AppScheme", payload: "LaunchOnly" },
  ],

  sessions: {
    admin: {
      status: "signedIn",
      wallet: false,
      admin: true,
      moderator: true,
      githubId: "18633264",
      githubLogin: "shawmakesmagic",
      avatarInitials: "SM",
      email: "shaw@slop.cash",
      emailVerified: true,
    },
    contributor: {
      status: "signedIn",
      wallet: false,
      admin: false,
      githubId: "94050636",
      githubLogin: "octocat",
      avatarInitials: "OC",
      email: "octocat@example.org",
      emailVerified: true,
    },
    wallet: {
      status: "signedIn",
      wallet: true,
      admin: false,
      githubId: "94050636",
      githubLogin: "octocat",
      avatarInitials: "0x",
      walletAddress: "0x71C7...9A4e",
      email: "",
      emailVerified: false,
    },
    signedOut: {
      status: "signedOut",
      wallet: false,
      admin: false,
    },
  },

  projects: [
    {
      id: "eliza",
      slug: "eliza",
      name: "elizaOS",
      repo: "elizaOS/eliza",
      tier: "featured",
      status: "active",
      cleared: true,
      description: "Autonomous multi-agent framework in TypeScript with plugin runtime, memory graphs, and verifiable action rails.",
      rewardKind: "monthly-pool",
      amount: "$12,000",
      exactAmount: "12,000 USDC",
      unit: "/mo",
      fundingTag: "Vaulted",
      fundingState: "Funded",
      chain: "Base",
      assetKind: "ApprovedStablecoin",
      symbol: "USDC",
      vaultAddress: "0x4B91e83c17A2F0246a9c8B5e43a01f74C8219E10",
      coversMonths: 4,
      maintainerSharePct: 10,
      nextMonthSharePct: null,
      reviewBudget: { funded: "$2,400", cap: "$3,000", pct: 80, committed: true },
      merges30d: 142,
      reviews30d: 318,
      integrationBranch: "develop",
      intakeCap: 150,
      closureConsent: false,
      submissionFee: true,
      wantedIssues: true,
      reportDeposit: true,
      honorSystem: false,
      securityBounty: {
        status: "open",
        rewardMode: "combined",
        gross: "$50,000",
        researcherShare: "$37,500 (75%)",
        slopShare: "$12,500 (25%)",
        eligibility: "critical-loss-of-funds",
        fundingLabel: "Vaulted on Base",
        intakeRepo: "elizaOS/eliza",
        scope: ["packages/core/src/runtime/**", "packages/plugin-evm/src/signer/**", "packages/plugin-solana/src/escrow/**"],
        exclusions: ["Third-party RPC outages", "Social engineering or phishing", "Known issues in archived v0 branches"],
      },
      fundedBy: [
        { depositor: "0x92aF...31b4", amount: "36,000 USDC", chain: "Base", date: "Nov 18, 2026", tx: "0x8a1f...c209" },
        { depositor: "0x31dE...881c", amount: "12,000 USDC", chain: "Base", date: "Oct 29, 2026", tx: "0x4e72...11f0" },
      ],
      wantedWork: [
        { number: 4812, title: "Enforce deterministic plugin capability boundaries at runtime boot", wanted: true, claimed: false, tier: "Large" },
        { number: 4799, title: "Fix stale provider cache invalidation on concurrent room updates", wanted: true, claimed: false, tier: "Medium" },
        { number: 4784, title: "Add streaming abort propagation to model adapter pipeline", wanted: true, claimed: true, tier: "Medium" },
        { number: 4771, title: "Harden webhook signature verification against timing leaks", wanted: false, claimed: false, tier: "Small" },
      ],
      standings: [
        { login: "octocat", points: 420, merges: 9, reviews: 14, traceDoubled: true },
        { login: "kyle-dev", points: 310, merges: 6, reviews: 11, traceDoubled: false },
        { login: "lin-sec", points: 240, merges: 4, reviews: 8, traceDoubled: true },
        { login: "mira-oss", points: 180, merges: 5, reviews: 4, traceDoubled: false },
      ],
    },
    {
      id: "slop",
      slug: "slop",
      name: "Slop",
      repo: "SlopDotCash/slopdotcash",
      tier: "featured",
      status: "active",
      cleared: true,
      description: "Verified open-source funding, Quint/Dafny specification core, Slopbot triage, and multi-chain escrow settlement.",
      rewardKind: "monthly-pool",
      amount: "$8,500",
      exactAmount: "8,500 USDC",
      unit: "/mo",
      fundingTag: "Vaulted",
      fundingState: "Funded",
      chain: "Base",
      assetKind: "ApprovedStablecoin",
      symbol: "USDC",
      vaultAddress: "0x1A2c4F90E1bD67c08e522D9aF8100C73E1a944B2",
      coversMonths: 3,
      maintainerSharePct: 0,
      nextMonthSharePct: 5,
      reviewBudget: { funded: "$1,500", cap: "$2,000", pct: 75, committed: true },
      merges30d: 96,
      reviews30d: 204,
      integrationBranch: "develop",
      intakeCap: 100,
      closureConsent: false,
      submissionFee: true,
      wantedIssues: true,
      reportDeposit: true,
      honorSystem: false,
      securityBounty: {
        status: "open",
        rewardMode: "combined",
        gross: "$25,000",
        researcherShare: "$18,750 (75%)",
        slopShare: "$6,250 (25%)",
        eligibility: "critical-loss-of-funds",
        fundingLabel: "Vaulted on Base",
        intakeRepo: "SlopDotCash/slopdotcash",
        scope: ["packages/contracts/evm/src/**", "packages/contracts/solana/programs/**", "apps/settlement/src/**"],
        exclusions: ["Local test fixtures and mock signers", "Rate limits on public read endpoints"],
      },
      fundedBy: [
        { depositor: "0x55b0...e219", amount: "25,500 USDC", chain: "Base", date: "Nov 22, 2026", tx: "0x99de...4a18" },
      ],
      wantedWork: [
        { number: 3761, title: "Optimize Solana Merkle leaf proof serialization for batch claims", wanted: true, claimed: false, tier: "Large" },
        { number: 3758, title: "Add reproducible trace receipt verification to CLI status command", wanted: true, claimed: false, tier: "Medium" },
        { number: 3749, title: "Tighten stale snapshot cache fallback on CycleArchive filters", wanted: false, claimed: false, tier: "Small" },
      ],
      standings: [
        { login: "shawmakesmagic", points: 510, merges: 12, reviews: 28, traceDoubled: true },
        { login: "octocat", points: 290, merges: 7, reviews: 9, traceDoubled: true },
        { login: "dev-rao", points: 160, merges: 4, reviews: 6, traceDoubled: false },
      ],
    },
    {
      id: "asi",
      slug: "asi",
      name: "ASI",
      repo: "asi-alliance/asi-core",
      tier: "featured",
      status: "active",
      cleared: true,
      description: "Decentralized inference router and verifiable agent benchmark suite rewarded in project tokens.",
      rewardKind: "monthly-pool",
      amount: "250,000 $CREDIT",
      exactAmount: "250,000 $CREDIT",
      unit: "/mo",
      fundingTag: "Promised",
      fundingState: "Promised",
      chain: "Solana",
      assetKind: "ProjectToken",
      symbol: "$CREDIT",
      vaultAddress: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
      coversMonths: 0,
      maintainerSharePct: 15,
      nextMonthSharePct: null,
      reviewBudget: null,
      merges30d: 64,
      reviews30d: 118,
      integrationBranch: "main",
      intakeCap: 80,
      closureConsent: false,
      submissionFee: true,
      wantedIssues: true,
      reportDeposit: true,
      honorSystem: true,
      securityBounty: null,
      fundedBy: [],
      wantedWork: [
        { number: 912, title: "Implement deterministic batch verifier for inference receipts", wanted: true, claimed: false, tier: "Large" },
        { number: 905, title: "Reduce cold-start latency in WASM tokenizer bindings", wanted: true, claimed: true, tier: "Medium" },
      ],
      standings: [
        { login: "kyle-dev", points: 360, merges: 8, reviews: 10, traceDoubled: false },
        { login: "mira-oss", points: 210, merges: 5, reviews: 7, traceDoubled: true },
      ],
    },
    {
      id: "escrow-guard",
      slug: "escrow-guard",
      name: "Escrow Guard",
      repo: "open-escrow/guard-contracts",
      tier: "featured",
      status: "active",
      cleared: true,
      description: "Formal EVM & Solana vault contracts — private security bounty program only.",
      rewardKind: "bounty-only",
      amount: "$15,000",
      exactAmount: "15,000 USDC",
      unit: "/ finding",
      fundingTag: "Vaulted",
      fundingState: "Funded",
      chain: "Ethereum",
      assetKind: "ApprovedStablecoin",
      symbol: "USDC",
      vaultAddress: "0x88fA12C490b341eD209fE67432aB991C0823d004",
      coversMonths: 0,
      maintainerSharePct: 0,
      nextMonthSharePct: null,
      reviewBudget: null,
      merges30d: 0,
      reviews30d: 0,
      integrationBranch: "main",
      intakeCap: null,
      closureConsent: false,
      submissionFee: false,
      wantedIssues: false,
      reportDeposit: true,
      honorSystem: false,
      securityBounty: {
        status: "open",
        rewardMode: "bounty-only",
        gross: "$15,000",
        researcherShare: "$11,250 (75%)",
        slopShare: "$3,750 (25%)",
        eligibility: "any-valid-finding",
        fundingLabel: "Vaulted on Ethereum",
        intakeRepo: "open-escrow/guard-contracts",
        scope: ["contracts/VaultEscrow.sol", "contracts/MerkleDistributor.sol"],
        exclusions: ["Gas micro-optimizations without security impact"],
      },
      fundedBy: [
        { depositor: "0x24c1...77e2", amount: "15,000 USDC", chain: "Ethereum", date: "Nov 10, 2026", tx: "0x5bc2...881a" },
      ],
      wantedWork: [],
      standings: [],
    },
    // Community projects (12 entries so 10-per-page pagination genuinely spans 2 pages!)
    { id: "vibelang", slug: "vibelang", name: "VibeLang", repo: "lalalune/vibelang", tier: "community", status: "active", cleared: true, description: "Effect-typed TypeScript dialect with zero-boilerplate typed errors and services.", rewardKind: "monthly-pool", amount: "$3,000", exactAmount: "3,000 USDC", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 2, maintainerSharePct: 0, merges30d: 44, reviews30d: 82, wantedWork: [{ number: 214, title: "Improve source map column precision for try expressions", wanted: true, claimed: false, tier: "Medium" }], standings: [{ login: "octocat", points: 150, merges: 4, reviews: 5, traceDoubled: true }], fundedBy: [{ depositor: "0x70c3...1a92", amount: "6,000 USDC", chain: "Base", date: "Nov 14, 2026", tx: "0x12ef...9901" }] },
    { id: "quint-tools", slug: "quint-tools", name: "Quint Tools", repo: "formal-oss/quint-tools", tier: "community", status: "active", cleared: true, description: "Incremental simulator witnesses and trace visualizers for Quint specifications.", rewardKind: "monthly-pool", amount: "$2,500", exactAmount: "2,500 USDC", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 2, maintainerSharePct: 10, merges30d: 29, reviews30d: 51, wantedWork: [], standings: [], fundedBy: [] },
    { id: "sol-anchor-kit", slug: "sol-anchor-kit", name: "Sol Anchor Kit", repo: "sol-kit/anchor-kit", tier: "community", status: "active", cleared: true, description: "Zero-dependency Token-2022 escrow helpers and deterministic PDA test harnesses.", rewardKind: "monthly-pool", amount: "18 SOL", exactAmount: "18 SOL", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Solana", assetKind: "NativeCoin", symbol: "SOL", coversMonths: 3, maintainerSharePct: 0, merges30d: 31, reviews30d: 48, wantedWork: [], standings: [], fundedBy: [] },
    { id: "alchemy-edge", slug: "alchemy-edge", name: "Alchemy Edge", repo: "edge-infra/alchemy-edge", tier: "community", status: "active", cleared: true, description: "Typed Cloudflare Workers & SQLite Durable Objects deployment primitives.", rewardKind: "monthly-pool", amount: "$2,000", exactAmount: "2,000 USDC", unit: "/mo", fundingTag: "Promised", fundingState: "Promised", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 0, honorSystem: true, maintainerSharePct: 5, merges30d: 19, reviews30d: 33, wantedWork: [], standings: [], fundedBy: [] },
    { id: "bombadil-ui", slug: "bombadil-ui", name: "Bombadil UI", repo: "antithesis-oss/bombadil-ui", tier: "community", status: "active", cleared: true, description: "Property-based browser explorer extensions for React state machines.", rewardKind: "monthly-pool", amount: "$1,800", exactAmount: "1,800 USDC", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 1, maintainerSharePct: 0, merges30d: 21, reviews30d: 40, wantedWork: [], standings: [], fundedBy: [] },
    { id: "dafny-bridge", slug: "dafny-bridge", name: "Dafny Bridge", repo: "verify-oss/dafny-bridge", tier: "community", status: "active", cleared: true, description: "Fast Z3 proof caching and LemmaScript contract translators.", rewardKind: "monthly-pool", amount: "$1,500", exactAmount: "1,500 USDC", unit: "/mo", fundingTag: "Configured", fundingState: "PoolWithdrawn", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 0, maintainerSharePct: 0, merges30d: 14, reviews30d: 26, wantedWork: [], standings: [], fundedBy: [] },
    { id: "trace-cleaner", slug: "trace-cleaner", name: "Trace Cleaner", repo: "agent-evals/trace-cleaner", tier: "community", status: "active", cleared: true, description: "Credential-stripping export cleaner for private agent sessions under v4 terms.", rewardKind: "monthly-pool", amount: "$1,200", exactAmount: "1,200 USDC", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Robinhood Chain", assetKind: "ApprovedStablecoin", symbol: "USDG", coversMonths: 5, maintainerSharePct: 0, merges30d: 27, reviews30d: 38, wantedWork: [], standings: [], fundedBy: [] },
    { id: "mcp-workbench", slug: "mcp-workbench", name: "MCP Workbench", repo: "tooling-oss/mcp-workbench", tier: "community", status: "active", cleared: true, description: "Schema-checked local MCP inspector and sandbox test runner.", rewardKind: "points-only", amount: "Points only", exactAmount: "Points only", unit: "", fundingTag: null, fundingState: "PointsOnly", chain: null, assetKind: null, symbol: null, coversMonths: 0, maintainerSharePct: 0, merges30d: 33, reviews30d: 61, wantedWork: [], standings: [], fundedBy: [] },
    { id: "radix-tokens", slug: "radix-tokens", name: "Radix Tokens", repo: "design-oss/radix-tokens", tier: "community", status: "active", cleared: true, description: "OKLCH WCAG-AA contrast verifier and Tailwind v4 theme generator.", rewardKind: "monthly-pool", amount: "$1,000", exactAmount: "1,000 USDC", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Base", assetKind: "ApprovedStablecoin", symbol: "USDC", coversMonths: 3, maintainerSharePct: 0, merges30d: 16, reviews30d: 29, wantedWork: [], standings: [], fundedBy: [] },
    { id: "effect-sqlite", slug: "effect-sqlite", name: "Effect SQLite", repo: "effect-oss/effect-sqlite", tier: "community", status: "active", cleared: true, description: "Transactional migration engine for Durable Object SQLite stores.", rewardKind: "monthly-pool", amount: "0.75 ETH", exactAmount: "0.75 ETH", unit: "/mo", fundingTag: "Vaulted", fundingState: "Funded", chain: "Ethereum", assetKind: "NativeCoin", symbol: "ETH", coversMonths: 2, maintainerSharePct: 0, merges30d: 18, reviews30d: 34, wantedWork: [], standings: [], fundedBy: [] },
    { id: "merkle-audit", slug: "merkle-audit", name: "Merkle Audit", repo: "settle-oss/merkle-audit", tier: "community", status: "active", cleared: true, description: "Independent CLI verifier for Slop monthly payout roots and receipts.", rewardKind: "monthly-pool", amount: "50,000 $EPYH", exactAmount: "50,000 $EPYH", unit: "/mo", fundingTag: "Promised", fundingState: "Promised", chain: "Base", assetKind: "ProjectToken", symbol: "$EPYH", coversMonths: 0, honorSystem: true, maintainerSharePct: 0, merges30d: 11, reviews30d: 17, wantedWork: [], standings: [], fundedBy: [] },
    { id: "git-witness", slug: "git-witness", name: "Git Witness", repo: "provenance-oss/git-witness", tier: "community", status: "active", cleared: true, description: "Commit-graph attestation and signed provenance checks for open-source merges.", rewardKind: "points-only", amount: "Points only", exactAmount: "Points only", unit: "", fundingTag: null, fundingState: "PointsOnly", chain: null, assetKind: null, symbol: null, coversMonths: 0, maintainerSharePct: 0, merges30d: 9, reviews30d: 14, wantedWork: [], standings: [], fundedBy: [] },
  ],

  contributors: [
    { login: "shawmakesmagic", name: "Shaw Walters", role: "Steward · Slop", joined: "Jul 2026", wallet: "0x4B91...9E10", pointsMonth: 510, merges: 12, reviews: 28, traceDoubled: true },
    { login: "octocat", name: "Mona Octocat", role: "Contributor", joined: "Aug 2026", wallet: "0x71C7...9A4e", pointsMonth: 860, merges: 20, reviews: 28, traceDoubled: true },
    { login: "kyle-dev", name: "Kyle Park", role: "Contributor", joined: "Aug 2026", wallet: "7xKX...gAsU", pointsMonth: 670, merges: 14, reviews: 21, traceDoubled: false },
    { login: "lin-sec", name: "Lin Chen", role: "Security Researcher", joined: "Sep 2026", wallet: "0x9d12...44bA", pointsMonth: 410, merges: 7, reviews: 15, traceDoubled: true },
    { login: "mira-oss", name: "Mira Patel", role: "Steward · ASI", joined: "Aug 2026", wallet: "0x31dE...881c", pointsMonth: 390, merges: 10, reviews: 11, traceDoubled: true },
    { login: "dev-rao", name: "Arjun Rao", role: "Contributor", joined: "Oct 2026", wallet: "0x8820...f0c1", pointsMonth: 250, merges: 6, reviews: 9, traceDoubled: false },
  ],

  pointTiers: [
    { tier: "Micro", points: 10 },
    { tier: "Small", points: 30 },
    { tier: "Medium", points: 90 },
    { tier: "Large", points: 240 },
    { tier: "XL", points: 600 },
    { tier: "Exceptional", points: 1200 },
  ],

  reviewTiers: [
    { tier: "Triage", points: 10 },
    { tier: "Standard", points: 30 },
    { tier: "Deep", points: 90 },
    { tier: "Specialist", points: 240 },
  ],

  penalties: [
    { label: "Spam", action: "Close + account review", points: -50 },
    { label: "Scam or malicious", action: "Close + account review", points: -250 },
    { label: "Clear violation of a quoted project rule", action: "Close", points: -20 },
    { label: "Required evidence missing from a signed Slop PR", action: "Label", points: -15 },
    { label: "Low quality", action: "Close", points: -15 },
    { label: "Duplicate", action: "Close", points: -10 },
    { label: "Out of scope", action: "Close", points: -10 },
  ],

  cycles: [
    { projectId: "eliza", projectName: "elizaOS", cycleId: "2026-11", state: "review", stage: "Suggested", amount: "$12,000", contributors: 94, merged: 142, reviews: 318, reviewEnds: "Dec 4, 2026", generatedAt: "Dec 1, 2026 00:05 UTC", ownerCutPct: 10, allocations: [
      { login: "octocat", share: "18.4%", points: 420, gross: "$2,208.00", fee: "$44.16", net: "$2,163.84", status: "Under review" },
      { login: "kyle-dev", share: "13.6%", points: 310, gross: "$1,632.00", fee: "$32.64", net: "$1,599.36", status: "Under review" },
      { login: "lin-sec", share: "10.5%", points: 240, gross: "$1,260.00", fee: "$25.20", net: "$1,234.80", status: "Under review" },
    ] },
    { projectId: "slop", projectName: "Slop", cycleId: "2026-11", state: "approved", stage: "Approved", amount: "$8,500", contributors: 41, merged: 96, reviews: 204, reviewEnds: "Dec 3, 2026", generatedAt: "Dec 1, 2026 00:08 UTC", ownerCutPct: 0, allocations: [
      { login: "shawmakesmagic", share: "24.0%", points: 510, gross: "$2,040.00", fee: "$40.80", net: "$1,999.20", status: "Approved" },
      { login: "octocat", share: "13.6%", points: 290, gross: "$1,156.00", fee: "$23.12", net: "$1,132.88", status: "Approved" },
    ] },
    { projectId: "eliza", projectName: "elizaOS", cycleId: "2026-10", state: "paid", stage: "Paid", amount: "$12,000", contributors: 112, merged: 168, reviews: 390, reviewEnds: "Nov 4, 2026", generatedAt: "Nov 1, 2026 00:04 UTC", ownerCutPct: 10, allocations: [
      { login: "octocat", share: "15.2%", points: 380, gross: "$1,824.00", fee: "$36.48", net: "$1,787.52", status: "Paid" },
      { login: "lin-sec", share: "11.0%", points: 275, gross: "$1,320.00", fee: "$26.40", net: "$1,293.60", status: "Paid" },
    ] },
    { projectId: "asi", projectName: "ASI", cycleId: "2026-10", state: "paid", stage: "Paid", amount: "$6,000", contributors: 34, merged: 71, reviews: 129, reviewEnds: "Nov 4, 2026", generatedAt: "Nov 1, 2026 00:09 UTC", ownerCutPct: 15, allocations: [
      { login: "kyle-dev", share: "21.0%", points: 360, gross: "$1,260.00", fee: "$25.20", net: "$1,234.80", status: "Paid" },
    ] },
    { projectId: "eliza", projectName: "elizaOS", cycleId: "2026-09", state: "paid", stage: "Paid", amount: "$10,000", contributors: 89, merged: 134, reviews: 295, reviewEnds: "Oct 4, 2026", generatedAt: "Oct 1, 2026 00:06 UTC", ownerCutPct: 10, allocations: [] },
  ],

  payouts: {
    monthlyAwards: [
      { id: "aw-1", projectId: "eliza", projectName: "elizaOS", period: "2026-11", chain: "Base", amount: "2,163.84 USDC", status: "Under review", tone: "info" },
      { id: "aw-2", projectId: "slop", projectName: "Slop", period: "2026-11", chain: "Base", amount: "1,132.88 USDC", status: "Approved · Ready for consent", tone: "ok", needsConsent: true, consented: false },
    ],
    payments: [
      { id: "pay-1", projectId: "eliza", projectName: "elizaOS", period: "2026-10", chain: "Base", amount: "1,787.52 USDC", deliveryState: "paid", status: "Paid", tone: "ok", tx: "0x72b4...91d0" },
      { id: "pay-2", projectId: "sol-anchor-kit", projectName: "Sol Anchor Kit", period: "2026-10", chain: "Solana", amount: "4.12 SOL", deliveryState: "needs_wallet", status: "Awaiting wallet", tone: "warn", tx: null },
    ],
    directTransfers: [
      { id: "dt-1", projectId: "escrow-guard", projectName: "Escrow Guard", period: "2026-09", chain: "Ethereum", amount: "11,250 USDC", status: "Received", tx: "0x3c91...7a22" },
    ],
    referrals: [
      { code: "SLOP-OCTO-26", invitedProject: "VibeLang", claimable: "120.00 USDC", status: "Claimable", claimed: false },
    ],
  },

  inboxNotices: [
    { id: "n-1", kind: "case", title: "Private security case sc_9f2a8c41b0e7 received maintainer response", project: "elizaOS", date: "Dec 1, 2026", unread: true, requiresAck: true, acknowledged: false, href: "#security" },
    { id: "n-2", kind: "payout", title: "November 2026 Slop allocation approved ($1,132.88 net USDC)", project: "Slop", date: "Dec 1, 2026", unread: true, requiresAck: false, acknowledged: false, href: "#earnings" },
    { id: "n-3", kind: "fee", title: "Submission fee refunded for elizaOS/eliza #4810 (merged)", project: "elizaOS", date: "Nov 29, 2026", unread: false, requiresAck: false, acknowledged: false, href: "#fee/elizaOS/eliza/4821" },
    { id: "n-4", kind: "points", title: "Points review completed for PR #3743 (+240 Points · Large)", project: "Slop", date: "Nov 27, 2026", unread: false, requiresAck: false, acknowledged: false, href: "#points" },
  ],

  securityCases: [
    { id: "sc_9f2a8c41b0e7", projectId: "eliza", projectName: "elizaOS", title: "Unchecked plugin sandbox escape via dynamic capability import", severity: "Critical", status: "Triaged · Award pending", depositStatus: "Refunded on first response", updatedAt: "Dec 1, 2026", researcher: "octocat", award: "$37,500 net (75%)" },
    { id: "sc_4d11e7a03c19", projectId: "slop", projectName: "Slop", title: "Nonce replay window on cross-chain deposit receipt verification", severity: "High", status: "Submitted · Awaiting maintainer", depositStatus: "Held in deposit contract", updatedAt: "Nov 30, 2026", researcher: "octocat", award: "Pending triage" },
  ],

  traces: [
    { runId: "tr-1", projectId: "eliza", provider: "anthropic", model: "claude-opus-4-6", termsVersion: "v4", finalizedAt: "Dec 1, 2026", pullRequest: "Merged Dec 2, 2026", doubling: "eligible", label: "Qualifies (checked at merge)" },
    { runId: "tr-2", projectId: "slop", provider: "openai", model: "gpt-5.3-codex", termsVersion: "v4", finalizedAt: "Dec 1, 2026", pullRequest: "Not recorded", doubling: "eligible", label: "Qualifies (checked at merge)" },
    { runId: "tr-3", projectId: "vibelang", provider: "google", model: "gemini-3-pro", termsVersion: "v3", finalizedAt: "Nov 26, 2026", pullRequest: "Closed Nov 27, 2026", doubling: "older_terms", label: "Not eligible: uploaded under earlier terms" },
    { runId: "tr-4", projectId: "asi", provider: "anthropic", model: "claude-sonnet-4-5", termsVersion: "v4", finalizedAt: "Nov 24, 2026", pullRequest: "Merged Nov 25, 2026", doubling: "duplicate_trace", label: "Not eligible: same file as an earlier trace" },
    { runId: "tr-5", projectId: "eliza", provider: "openai", model: "gpt-5.3-codex", termsVersion: "v4", finalizedAt: "Nov 20, 2026", pullRequest: "Merged Nov 21, 2026", doubling: "eligible", label: "Qualifies (checked at merge)" },
  ],

  requestedRepos: [
    { repo: "vercel/next.js", contributors: 48, lastFlagged: "Dec 1, 2026", flaggedByMe: true },
    { repo: "effect-ts/effect", contributors: 39, lastFlagged: "Nov 30, 2026", flaggedByMe: false },
    { repo: "informalsystems/quint", contributors: 27, lastFlagged: "Nov 28, 2026", flaggedByMe: true },
    { repo: "foundry-rs/foundry", contributors: 22, lastFlagged: "Nov 25, 2026", flaggedByMe: false },
    { repo: "anza-xyz/agave", contributors: 19, lastFlagged: "Nov 22, 2026", flaggedByMe: false },
  ],

  adminQueue: {
    applications: [
      { id: "app-42", repo: "alchemy-run/alchemy-v2", applicant: "sam-cf", clearance: "Ready", slopbot: "Installed", security: "Verified", status: "Pending activation" },
      { id: "app-41", repo: "solana-labs/token-2022-kit", applicant: "sol-builder", clearance: "Needs rescan", slopbot: "Installed", security: "Missing", status: "Incomplete" },
    ],
    incompleteAssessments: [
      { pr: "elizaOS/eliza#4821", reason: "Model timeout during deep diff inspection", attempts: 2, queuedAt: "Dec 1, 2026 14:12 UTC" },
      { pr: "SlopDotCash/slopdotcash#3759", reason: "Waiting on fresh GitHub merge SHA", attempts: 1, queuedAt: "Dec 1, 2026 13:45 UTC" },
    ],
    feeConversions: [
      { id: "fc-19", chain: "Base", fromAmount: "1,240.00 USDC", toAmount: "184,200 SLOP", route: "Aerodrome", status: "Settled", tx: "0xaa02...19f3" },
      { id: "fc-18", chain: "Solana", fromAmount: "14.5 SOL", toAmount: "312,000 SLOP", route: "Jupiter", status: "Pending sweep", tx: null },
    ],
  },

  standingDeposit: {
    network: "Robinhood Chain",
    contract: "0x446604d5c3Cc99c60CCE3d5C4357BC60f5b45993",
    token: "0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE",
    keptTo: "0x000000000000000000000000000000000000dEaD",
    keepFeeLabel: "keep-fee",
    openCap: 10,
    strikeWindowDays: 21,
    strikeGraceHours: 48,
    withdrawWaitDays: 21,
    coverDays: 340,
    reclaimDays: 365,
    quote: "1,480 SLOP",
    previousDueAmount: "1,420 SLOP",
    depositId: 17,
    paidAt: "18 November 2026",
    coverEndsAt: "24 October 2027",
    withdrawRequestedAt: "2 December 2026",
    withdrawDueBackAt: "23 December 2026",
    depositTx: "0x94c2e18b40f17a6d5e03a91c82b04d1f3a6e7b8091c2d3e4f5a6b7c8d9e0f1a2",
    depositTxUrl: "https://robin.etherscan.io/tx/0x94c2e18b40f17a6d5e03a91c82b04d1f3a6e7b8091c2d3e4f5a6b7c8d9e0f1a2",
    covers: [
      { repository: "elizaOS/eliza", pullNumber: 4821, state: "watch" },
      { repository: "SlopDotCash/slopdotcash", pullNumber: 3764, state: "pending" },
      { repository: "elizaOS/eliza", pullNumber: 4810, state: "clear" },
    ],
  },

  vettingEvidence: {
    defaultLookup: { assessmentId: "asm_eliza_20261128_01", runId: "run_scan_9f4b21c8" },
    policyVersion: "vetting-policy-v2.4",
    retentionBoundary: "Successful admission evidence stays permanent; ordinary scan evidence waits 90 days after closure. Every read or download requires a fresh audited grant.",
    runs: [
      {
        assessmentId: "asm_eliza_20261128_01",
        runId: "run_scan_9f4b21c8",
        manifestSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        permanentAdmissionEvidence: false,
        expiresAt: null,
        assembly: {
          retained: true,
          reason: "Quarantined dynamic eval stub detected during sandboxed postinstall check.",
        },
        objects: [
          {
            sha256: "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
            label: "postinstall-diff.patch",
            kind: "diff",
            contentType: "text/plain",
            sizeBytes: 1842,
            state: "stored-unverified",
            streamed: false,
            verifiedText: "--- a/packages/plugin-demo/package.json\n+++ b/packages/plugin-demo/package.json\n@@ -14,3 +14,4 @@\n   \"scripts\": {\n     \"build\": \"tsc\",\n+    \"postinstall\": \"node -e \\\"require('https').get('https://invalid.test/probe')\\\"\"\n   }\n",
          },
          {
            sha256: "a8f5f167f44f4964e6c998dee827110c4c9178b5e81f2a1d390b557120e4d819",
            label: "sandbox-syscall-trace.tar.gz",
            kind: "archive",
            contentType: "application/octet-stream",
            sizeBytes: 429184,
            state: "stored-unverified",
            streamed: true,
            verifiedText: null,
          },
        ],
      },
    ],
  },

  receipts: {
    builtAt: "2026-12-03T18:00:00Z",
    items: [
      {
        anchor: "eliza-2026-10",
        projectId: "eliza",
        project: "elizaOS",
        month: "2026-10",
        networkName: "Base",
        asset: "USDC",
        stable: true,
        contributors: 3,
        total: "4,319.92",
        fee: "88.16",
        feeExact: true,
        firstSentAt: "2026-11-04T16:12:00Z",
        lastSentAt: "2026-11-04T16:18:00Z",
        own: { payments: 1, total: "1,176.00" },
        privateRecords: true,
        reserved: "420.00",
        merges: {
          windowDays: 30,
          asOf: "2026-11-04T16:20:00Z",
          repositories: [
            { repository: "elizaOS/eliza", mergedOutside: 168, medianHours: 14 },
          ],
        },
        recipients: [
          {
            login: "octocat",
            received: "1,787.52",
            transactions: [
              { id: "0x72b4e819a0c35f114d9081b76e2a1f4c890b21d0", url: "https://basescan.org/tx/0x72b4e819a0c35f114d9081b76e2a1f4c890b21d0" },
            ],
          },
          {
            login: "lin-sec",
            received: "1,293.60",
            transactions: [
              { id: "0x4e72a910bc4412d83f10a77c90e1d44b338a11f0", url: "https://basescan.org/tx/0x4e72a910bc4412d83f10a77c90e1d44b338a11f0" },
            ],
          },
          {
            login: "kyle-dev",
            received: "1,238.80",
            transactions: [
              { id: "0x19d0f7c421a83e096c15b2a840d91e3b77f20a61", url: "https://basescan.org/tx/0x19d0f7c421a83e096c15b2a840d91e3b77f20a61" },
            ],
          },
        ],
      },
      {
        anchor: "slop-2026-10",
        projectId: "slop",
        project: "Slop",
        month: "2026-10",
        networkName: "Base",
        asset: "USDC",
        stable: true,
        contributors: 2,
        total: "2,116.80",
        fee: "43.20",
        feeExact: false,
        firstSentAt: "2026-11-04T15:02:00Z",
        lastSentAt: "2026-11-04T15:09:00Z",
        own: null,
        privateRecords: false,
        reserved: null,
        merges: {
          windowDays: 30,
          asOf: "2026-11-04T15:10:00Z",
          repositories: [
            { repository: "SlopDotCash/slopdotcash", mergedOutside: 96, medianHours: 9 },
          ],
        },
        recipients: [
          {
            login: "octocat",
            received: "1,234.80",
            transactions: [
              { id: "0x99de41c80f72b1138e4a05c9b27d1f6a88304a18", url: "https://basescan.org/tx/0x99de41c80f72b1138e4a05c9b27d1f6a88304a18" },
            ],
          },
          {
            login: null,
            received: "882.00",
            transactions: [
              { id: "0x3c18b490d2a57f610e9c214b8d30f5e712a98c44", url: "https://basescan.org/tx/0x3c18b490d2a57f610e9c214b8d30f5e712a98c44" },
            ],
          },
        ],
      },
    ],
  },

  agentAccess: {
    endpoint: "/mcp",
    notice: "The key lets your coding agent read your own Points, earnings and claims through Slop's MCP server. It cannot change, pay or claim anything. Keep it secret. Creating a new key or revoking stops the old one at once.",
    placeholderKey: "slop_ag_EXAMPLE0NOT0A0REAL0KEY0shown0once0x7f3k",
    rotatedPlaceholderKey: "slop_ag_EXAMPLE0ROTATED0NOT0A0REAL0KEY0q2m8",
    createdAt: "Dec 6, 2026, 14:05 UTC",
  },

  humanCheckKinds: [
    { id: "change-review", label: "Change review", handsOn: false },
    { id: "manual-qa", label: "Manual QA", handsOn: true },
    { id: "device-test", label: "Device test", handsOn: true },
    { id: "accessibility", label: "Accessibility check", handsOn: true },
    { id: "usability", label: "Usability walkthrough", handsOn: true },
  ],

  humanCheckNetworks: [
    { id: "base", label: "Base · USDC", asset: "USDC" },
    { id: "robinhood", label: "Robinhood Chain · USDG", asset: "USDG" },
    { id: "solana", label: "Solana · USDC", asset: "USDC" },
  ],

  humanChecks: [
    { id: "hc-101", kind: "manual-qa", repo: "elizaOS/eliza", baseRevision: "9c1e4a7", packageDigest: "sha256:4f1c…a913", network: "base", feeMicro: 40000000, shareBps: 8000, requester: "octocat", checker: "", phase: "Open", steps: "Install the plugin from the branch, run the onboarding flow twice, and confirm the second run reuses the saved agent.", expected: "No duplicate agent is created and the saved agent loads.", openedAt: "Dec 6, 2026 09:12 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "" },
    { id: "hc-102", kind: "device-test", repo: "sol-kit/anchor-kit", baseRevision: "51ab0d2", packageDigest: "sha256:aa07…31c2", network: "robinhood", feeMicro: 25000000, shareBps: 8500, requester: "maria-dev", checker: "", phase: "Open", steps: "On an iPhone and an Android phone, connect a wallet through the new deep link and sign one message.", expected: "Both phones return to the page signed in.", openedAt: "Dec 6, 2026 08:40 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "" },
    { id: "hc-103", kind: "accessibility", repo: "design-oss/radix-tokens", baseRevision: "e0d93b4", packageDigest: "sha256:7d22…0be9", network: "base", feeMicro: 60000000, shareBps: 8250, requester: "jkent", checker: "", phase: "Open", steps: "Tab through the new date picker with a screen reader at 200% zoom.", expected: "Every control is reachable, named and visible.", openedAt: "Dec 5, 2026 21:03 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "" },
    { id: "hc-104", kind: "usability", repo: "SlopDotCash/slopdotcash", baseRevision: "c956817", packageDigest: "sha256:19be…c4d0", network: "base", feeMicro: 30000000, shareBps: 8000, requester: "octocat", checker: "rina-qa", phase: "Delivered", steps: "Walk through Add project as a first-time maintainer and note every point of confusion.", expected: "A maintainer can publish without help.", openedAt: "Dec 4, 2026 10:00 UTC", verdict: "Needs changes", notes: "The Rewards step hides the network choice below the fold on a laptop screen.", evidenceDigest: "sha256:b81f…e602", windowEndsAt: "Dec 8, 2026 16:20 UTC", disputeReason: "", resolution: "" },
    { id: "hc-105", kind: "change-review", repo: "lalalune/vibelang", baseRevision: "3a9f001", packageDigest: "sha256:0c4e…77a1", network: "solana", feeMicro: 12500000, shareBps: 8500, requester: "octocat", checker: "pat-reviews", phase: "Released", steps: "Read the parser change and say whether it is ready to submit.", expected: "A verdict with reasons.", openedAt: "Nov 30, 2026 12:00 UTC", verdict: "Ready to submit", notes: "Clear change; tests cover the new branch.", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "Decided by the requester" },
    { id: "hc-106", kind: "manual-qa", repo: "edge-infra/alchemy-edge", baseRevision: "77c0e19", packageDigest: "sha256:d3a0…9f11", network: "base", feeMicro: 50000000, shareBps: 8000, requester: "octocat", checker: "rina-qa", phase: "Disputed", steps: "Deploy the example Worker locally and run the three listed requests.", expected: "Each request returns the documented status.", openedAt: "Dec 2, 2026 15:30 UTC", verdict: "Ready to submit", notes: "All good.", evidenceDigest: "sha256:5e9a…1c70", windowEndsAt: "", disputeReason: "The recording shows only the first request; the other two were not run.", resolution: "" },
    { id: "hc-107", kind: "device-test", repo: "tooling-oss/mcp-workbench", baseRevision: "a1b2c3d", packageDigest: "sha256:9911…ab03", network: "robinhood", feeMicro: 20000000, shareBps: 8250, requester: "octocat", checker: "", phase: "Refunded", steps: "Open the workbench on a tablet and run one tool call.", expected: "The call result renders.", openedAt: "Nov 28, 2026 08:00 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "No claim within 24 hours" },
    { id: "hc-108", kind: "manual-qa", repo: "effect-oss/effect-sqlite", baseRevision: "f00d2b1", packageDigest: "sha256:66c1…2d48", network: "base", feeMicro: 35000000, shareBps: 8500, requester: "maria-dev", checker: "octocat", phase: "Claimed", steps: "Run the migration on a copy of the sample database, stop it halfway, and run it again.", expected: "The second run completes and the schema matches.", openedAt: "Dec 6, 2026 07:15 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "" },
  ],

  slopDistribution: {
    month: "Illustration, not a filing",
    contributorShare: 180000,
    placedBefore: 80000,
    capBps: 2000,
    projects: [
      { id: "eliza", name: "elizaOS", asset: "USDC", weight: 15000, maintainerDecisions: true },
      { id: "slop", name: "Slop", asset: "USDC", weight: 5000, maintainerDecisions: true },
      { id: "escrow-guard", name: "Escrow Guard", asset: "USDC", weight: 3000, maintainerDecisions: false },
      { id: "vibelang", name: "VibeLang", asset: "USDG", weight: 2000, maintainerDecisions: true },
      { id: "quint-tools", name: "Quint Tools", asset: "USDC", weight: 1500, maintainerDecisions: true },
      { id: "sol-anchor-kit", name: "Sol Anchor Kit", asset: "USDC", weight: 500, maintainerDecisions: true },
      { id: "asi", name: "ASI", asset: "$CREDIT", weight: 0, maintainerDecisions: true, tokenPool: true },
    ],
  },

  termsPages: {
    referrals: {
      title: "Project referral program",
      stamp: "Terms set 11 November 2026. Status updated 17 November 2026.",
      statusHtml:
        '<p><strong>Status: funded and recording.</strong> SLOP holders approved funding this program in a <a class="text-link" href="https://app.umia.finance/p/slop-cash/market/referral-program-funding" target="_blank" rel="noreferrer">decision market on Umia</a> that closed on 12 November 2026 at 15:00 UTC. The funding outcome finished 15.3% above the do-nothing outcome; it needed 2%.</p>' +
        '<p>The 2,000,000 SLOP moved from the Slop Cash treasury to the referral contract the same day. Referrals can be named today, and since 12 November 2026 Slop Cash keeps the monthly record of accruals, starting with November 2026. Referrals are tallied monthly, and the first tally comes after November closes. No referred project has paid its contributors yet, so nothing has accrued. Slop Cash turns on monthly posting once there is a month to distribute, not before: a live posting key with nothing to post only adds risk (see the risks below).</p>',
      bodyHtml:
        "<h2>What the program is for</h2>" +
        "<p>Slop Cash pays open-source contributors from pools that projects fund. The program sets aside 2,000,000 SLOP (2% of supply) from the treasury's ecosystem allocation for the people who bring funded projects to Slop Cash. A referrer receives tokens only when a project they referred actually pays its contributors. A listing, a pledge or a funded vault that never pays produces nothing.</p>" +
        "<h2>How a referral is recorded</h2>" +
        '<ul><li>When a maintainer lists a project on <a class="text-link" href="#projects/new">slop.cash</a>, they may name the account that referred it. A referral link fills this in for them.</li>' +
        '<li>You can choose your own link name in <a class="text-link" href="#account">Account settings</a>. Your link is then <code>slop.cash/referral/&lt;your name&gt;</code>.</li>' +
        "<li>A link of the form <code>slop.cash/r/&lt;GitHub login&gt;</code> works too, with no setup.</li>" +
        "<li>A chosen name only points to your GitHub account, and the referral is recorded against that account. Saving a new name stops your old link, and a name one account has used is never given to another.</li>" +
        "<li>The referrer must be a signed-in slop.cash member.</li>" +
        "<li>The record is fixed once the project is submitted and cannot be changed later.</li>" +
        "<li>A project cannot refer itself, and its steward, Slop administrators and moderators cannot be named.</li></ul>" +
        "<h2>When tokens accrue</h2>" +
        "<ul><li>Only on a finalized contributor payout from the referred project, recorded as paid and confirmed on chain.</li>" +
        "<li>Only payouts in the 12 months after that project's first paid payout count.</li>" +
        "<li>The first month that can count is November 2026.</li></ul>" +
        "<h2>How much</h2>" +
        "<ul><li>3 SLOP for every 1 USDC of gross contributor payout, counted on stablecoin payouts only. This is a fixed token rate, not a dollar value.</li>" +
        "<li>At most 250,000 SLOP per referred project, over its lifetime.</li>" +
        "<li>At most 2,000,000 SLOP for the whole program. At this rate the full pool corresponds to about 666,667 USDC paid to contributors by referred projects.</li>" +
        "<li>A rate change applies only to later payouts. Filed months are never changed.</li></ul>" +
        "<h2>What does not count</h2>" +
        "<ul><li>Payouts in a project's own token or any other non-stablecoin asset.</li>" +
        "<li>Projects under a public hold.</li>" +
        "<li>Accounts under a participation ban.</li>" +
        "<li>The founders' accounts (<code>lalalune</code>, <code>drew-dot-com</code>), administrators and moderators. They can never receive referral tokens.</li></ul>" +
        "<h2>How tokens are distributed</h2>" +
        "<ul><li>After each closed UTC month, Slop Cash publishes a public file with every referrer's running total. Anyone can recompute it from the public payment record.</li>" +
        "<li>A fingerprint of that file (a Merkle root) is posted to the referral contract.</li>" +
        "<li>Referrers claim their own tokens from the contract with the Robinhood Chain wallet registered on their slop.cash account. Slop Cash sends no tokens to anyone.</li>" +
        "<li>A referrer without a registered wallet keeps their total, and it carries into later files.</li>" +
        "<li>Claimed tokens cannot be taken back.</li></ul>" +
        "<h2>The contract</h2>" +
        '<ul><li>Address on Robinhood Chain: <code>0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC</code>. Source: <code>ReferralDistributor.sol</code>. It is not upgradeable and can hold and pay out only SLOP.</li>' +
        "<li>It has had an AI-assisted internal review. It has not had an independent audit.</li>" +
        "<li>Owner: <code>0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7</code>, the Slop Cash S.P. operating wallet. Only after 365 days with no active file may the owner withdraw the remaining balance back to the treasury at <code>0x96028De971a9D37404F5030F6284b40640E2D1a2</code>.</li>" +
        "<li>Posting address: none usable today. Set to <code>0x000000000000000000000000000000000000dEaD</code> until the program is activated.</li></ul>" +
        "<h2>Risks</h2>" +
        "<ul><li>Whoever controls the posting address could post a false file and claim up to the contract's balance before the owner reacts. There is no built-in waiting period. The defences are an independent watcher on the contract, the owner's pause, and keeping the posting key separate from the owner key.</li>" +
        "<li>The owner can replace the poster, so the owner key is the root of trust for these tokens.</li>" +
        "<li>If referred projects pay out less than the pool covers, the remainder stays in the contract until the owner's 365-day withdrawal becomes available.</li></ul>" +
        "<h2>Changes</h2>" +
        "<p>If the terms change, this page is updated first and the date at the top changes. Changes apply only to later payouts.</p>" +
        "<h2>Contact</h2>" +
        '<p>Questions: <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#record">Slop Cash live record</a> · <a class="text-link" href="#receipts">Receipts</a> · <a class="text-link" href="https://app.umia.finance/p/slop-cash" target="_blank" rel="noreferrer">SLOP on Umia</a>',
    },

    buyback: {
      title: "SLOP buyback",
      stamp: "Terms set 12 November 2026. Changed 5 and 6 December 2026.",
      statusHtml:
        "<p><strong>Status: buyback live since 12 November 2026. Nothing bought yet.</strong> The first fees have come in from project payouts, but they are still below the minimum purchase size. The first purchase will be listed on this page with its transaction once it is confirmed on chain.</p>" +
        "<p><strong>Contributor share: computed, not yet claimable.</strong> Monthly filings start with the first month the owner names; none is filed or published yet. No SLOP moves to anyone until a distributor contract and the key that funds it are approved; until then the share stays in the Robinhood Chain fee wallet.</p>",
      bodyHtml:
        "<h2>What it is</h2>" +
        "<p>All of Slop's fee income buys SLOP on Robinhood Chain. Of the SLOP bought, a quarter is the contributor share, worked out each month for the contributors and maintainers of funded projects, and three quarters stay with the treasury. No new burn is made. It runs automatically. The money comes from Slop's fees, not from the treasury.</p>" +
        "<h2>Where the money comes from</h2>" +
        "<ul><li>Contributor rewards and returned unused funds: Slop's whole 2% fee goes to the buyback.</li>" +
        "<li>Private security bounties: Slop's whole 25% share goes to the buyback.</li>" +
        "<li>Only fees received from 12 November 2026 00:00 UTC count. Whether fees received before 5 December 2026 count in full or at the earlier half is an open decision.</li></ul>" +
        "<h2>How it works</h2>" +
        "<ul><li>Fees arrive in Slop's fee wallet on each network: Base, Ethereum, Solana and Robinhood Chain.</li>" +
        "<li>From Base, Ethereum and Solana, the USDC fee income is moved to Robinhood Chain as USDG through deBridge.</li>" +
        "<li>On Robinhood Chain, that USDG and the fees received there buy SLOP through KyberSwap. Fees received in SLOP count directly.</li>" +
        "<li>A quarter of all the SLOP bought, less what was burned before burning ended, is the contributor share. Each month offers the part of it that earlier months did not place. The other three quarters stay in the Robinhood Chain fee wallet for the treasury.</li>" +
        "<li>Every amount is worked out from a running total of what has come in and what has already been bought or shared, so a retry can never take the same share twice.</li></ul>" +
        "<h2>How the monthly contributor share is split</h2>" +
        "<ul><li>Projects are weighted by the stablecoin their vault reserved or paid to contributors that month, in US dollars, counted only for a six-decimal reference stablecoin. Project-token pools and other assets carry none for now.</li>" +
        "<li>No project receives more than 20% of the month's amount. What a capped project cannot take is shared again among the others by weight; what nobody can take, including what rounding down leaves, carries to the next month.</li>" +
        "<li>Inside a project, a quarter of its part goes to the maintainers who merged or closed outside pull requests that month, in proportion to how many each decided. With no such decision, it goes to contributors.</li>" +
        "<li>The rest goes to contributors in proportion to their accepted-work Points in the project's verified ledger for that month. A project with no such contributor carries its part to the next month.</li>" +
        "<li>Accounts on the payout exclusion list receive nothing. The share never changes Points or pool payments.</li></ul>" +
        "<h2>Limits</h2>" +
        "<p>Small fees add up until they reach these sizes, so purchases come in batches, not with every fee.</p>" +
        "<ul><li>A transfer to Robinhood Chain starts at 25 USDC. A purchase starts at 22.5 USDG.</li>" +
        "<li>At most 1,000 USDG of purchases per run and 5,000 per day.</li>" +
        "<li>A purchase is refused if the price would move more than 3% or the result could come in more than 1% below the quote.</li></ul>" +
        "<h2>Addresses</h2>" +
        "<ul><li>SLOP token on Robinhood Chain: <code>0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE</code></li>" +
        "<li>Burn address: <code>0x000000000000000000000000000000000000dEaD</code>. It also receives kept SLOP submission, report and standing deposits, so its balance is not only buyback burns; the fee journal records each buyback burn.</li>" +
        "<li>Fee wallet on Robinhood Chain, Base and Ethereum: <code>0x8f77C37D8650776bFe73c9b12B15209eE15D9b86</code></li>" +
        "<li>Fee wallet on Solana: <code>9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY</code></li></ul>" +
        "<h2>What to know</h2>" +
        "<ul><li>Nothing about the buyback or the contributor share is guaranteed. It buys only when fees come in, and there is no fixed amount or schedule.</li>" +
        "<li>Until 6 December 2026 part of the SLOP bought was to be burned. The running software keeps its released rule, burning half of the SLOP bought, until this change is released; that release ends burns once, and no new burn is signed after it. A burn signed before it may still land. Burns made stay burned.</li>" +
        "<li>Slop Cash holds the fee wallet keys. Software places each order within the limits above. The keys sign no contributor transfer.</li>" +
        "<li>The token's owner can pause the token. A pause stops purchases until it ends.</li>" +
        "<li>The 20% cap, the weight of project-token pools, the first month shared, the SLOP bought before it and the distributor contract are open decisions. If any changes, this page says so first.</li></ul>" +
        "<h2>Changes</h2>" +
        "<ul><li>12 November 2026: half of fee income bought SLOP, and half of what was bought was to be burned.</li>" +
        "<li>5 December 2026: all fee income buys SLOP; a quarter of what is bought was to be burned and three quarters held for the treasury.</li>" +
        "<li>6 December 2026: that quarter is shared monthly with contributors and maintainers instead of burned.</li></ul>" +
        "<h2>Details</h2>" +
        '<p>The full design, the contract review and the test evidence are in <code>docs/slop-buyback.md</code>. Questions: <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#record">Slop Cash live record</a> · <a class="text-link" href="#receipts">Receipts</a> · <a class="text-link" href="#earnings">Payouts</a> · <a class="text-link" href="#referrals">Referral program</a> · <a class="text-link" href="https://app.umia.finance/p/slop-cash" target="_blank" rel="noreferrer">SLOP on Umia</a>',
    },

    "october-allocation": {
      title: "October contributor allocation",
      stamp: "Terms set 11 November 2026. Status updated 18 November 2026.",
      statusHtml:
        '<p><strong>Status: not approved.</strong> SLOP holders decided this proposal in a one-day decision market on Umia, 16 November 2026, 17:00 UTC to 17 November 2026, 17:00 UTC, and it resolved to Do Nothing: <a class="text-link" href="https://app.umia.finance/p/slop-cash/market/october-contributor-allocation" target="_blank" rel="noreferrer">the market on Umia</a>.</p>' +
        "<p>No SLOP moved from the treasury, and no October allocation will be sent. The 30 September Contributors list is unchanged. Any later allocation would need a new holder decision; none is filed.</p>",
      bodyHtml:
        "<h2>What this is</h2>" +
        "<p>Slop Cash set its Contributors distribution (2,000,000 SLOP) from a snapshot on 30 September 2026. That list is published and does not change. People who began contributing in October are not on it.</p>" +
        "<p>This proposal asked holders whether to recognise October work with a second, smaller allocation of 1,000,000 SLOP (1% of supply) from the treasury's ecosystem and contributor programs reserve, which can be released only by a decision market.</p>" +
        "<p>The first distribution is not reduced, re-split or delayed. Tokens from it that are not claimed by 8 February 2027 return to the treasury as already published.</p>" +
        "<h2>Who would receive it</h2>" +
        "<ul><li>GitHub accounts with at least one accepted pull request or accepted review on a Slop-listed repository between 1 October 2026 00:00 UTC and 31 October 2026 23:59 UTC, as recorded in Slop's public contribution record.</li>" +
        "<li>About 190 accounts on the record published 11 November 2026.</li>" +
        "<li>The founders' accounts are excluded.</li>" +
        "<li>Accounts the S.P. identifies as farming volume are removed before the list is published.</li>" +
        "<li>Being on the first list does not exclude an account. October work counts for this allocation; earlier work does not.</li></ul>" +
        "<h2>How it is split</h2>" +
        "<ul><li>Every eligible account receives a base amount. The rest is weighted by accepted October work in the record, so more work receives more.</li>" +
        "<li>No account receives more than 10% of the allocation (100,000 SLOP).</li>" +
        "<li>The S.P. publishes the full list, every account and amount, before any transfer. The list states the date of the record it was built from.</li></ul>" +
        "<h2>How the tokens are delivered</h2>" +
        '<ul><li>Each recipient registers a Robinhood Chain wallet on <a class="text-link" href="#earnings">slop.cash Payouts</a>. The deadline is the same as the first distribution: 8 February 2027, 17:00 UTC.</li>' +
        "<li>The S.P. sends in batches from <code>0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7</code> to registered wallets and publishes each transaction.</li>" +
        "<li>Tokens are unlocked on receipt.</li>" +
        "<li>Any part of the 1,000,000 SLOP not sent once the final batch is recorded goes back to the treasury at <code>0x96028De971a9D37404F5030F6284b40640E2D1a2</code>.</li>" +
        "<li>There is nothing to apply for. Nobody from Slop Cash will message you about this allocation.</li></ul>" +
        "<h2>What passing does and does not do</h2>" +
        "<ul><li>Passing moves 1,000,000 SLOP from the treasury to the S.P. operating wallet. Nothing else.</li>" +
        "<li>It does not change the first Contributors distribution.</li>" +
        "<li>It creates no continuing program. Work after 31 October is not covered, and any later allocation would need its own proposal.</li></ul>" +
        "<h2>Risks</h2>" +
        "<ul><li>The receiving address is an ordinary wallet controlled by the S.P.'s Operator, not a contract. Holders rely on the S.P. to send according to the published list and to return the remainder.</li>" +
        "<li>October activity was concentrated. Before the cap, the ten most active accounts account for more than half of recorded October work, and much of it was produced by AI coding agents at high volume. The 10% cap and the removal of farming accounts limit this; they do not remove it.</li>" +
        "<li>Slop's review of how October work is sized is not finished, and one project's record ends early on 31 October. The list is built from the record as published on a stated date and is not rebuilt afterwards.</li>" +
        "<li>Up to 1,000,000 SLOP becomes freely transferable as batches go out.</li></ul>" +
        "<h2>Changes</h2>" +
        "<p>If the terms change before the market opens, this page is updated first and the date at the top changes. Once the market is open the terms do not change.</p>" +
        "<h2>Contact</h2>" +
        '<p>Questions: <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#record">Slop Cash live record</a> · <a class="text-link" href="#referrals">Referral terms</a> · <a class="text-link" href="https://app.umia.finance/p/slop-cash" target="_blank" rel="noreferrer">SLOP on Umia</a>',
    },

    privacy: {
      title: "Privacy policy",
      stamp: "Last updated 7 November 2026",
      statusHtml: "",
      bodyHtml:
        '<p>This policy covers the publishing tool that Slop Cash S.P. ("Slop Cash", "we") uses to post to its own official accounts: the Slop Cash Page on LinkedIn and @SlopCash on X. The tool is used only by us, for our own accounts. It is not offered to anyone else.</p>' +
        "<h2>What the tool does</h2>" +
        "<ul><li>Publishes posts written for the official Slop Cash accounts.</li>" +
        "<li>Reads statistics about those posts, such as impressions, clicks, reactions, comments and shares, so we can see which posts are useful to readers and write better ones.</li></ul>" +
        "<h2>What we collect</h2>" +
        "<ul><li>The posts we publish and their identifiers.</li>" +
        "<li>Statistics for our own posts and Page, as totals. We do not request or store lists of the individual members who viewed, reacted to or followed our accounts.</li>" +
        "<li>The access tokens LinkedIn and X issue to us so the tool can act for our accounts.</li></ul>" +
        "<p>We do not collect personal data about LinkedIn or X members, build profiles of anyone, use the data for advertising, or sell or share it with anyone.</p>" +
        "<h2>Where it is kept</h2>" +
        "<p>Post records and statistics are stored on servers we control. Access tokens are kept as secrets on those servers, never in source code or public files. Statistics are kept for up to 24 months and then deleted. Tokens are deleted when they expire or when access is revoked.</p>" +
        "<h2>Revoking access</h2>" +
        "<p>Any administrator of a Slop Cash account can revoke the tool's access at any time from that platform's settings for connected apps. The tool stops working for that account immediately.</p>" +
        "<h2>Changes</h2>" +
        "<p>If the tool starts collecting anything beyond what is listed here, we will update this page first and change the date at the top.</p>" +
        "<h2>Contact</h2>" +
        '<p>Questions about this policy: <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#record">Slop Cash live record</a>',
    },

    "secure-your-repo": {
      title: "Private security reporting for your repo",
      stamp: "Updated 3 December 2026.",
      statusHtml:
        "<p><strong>List your open-source repo on Slop Cash and get a private inbox for security reports, with the noise filtered out before it reaches you. Free.</strong></p>" +
        '<div style="margin-top:0.5rem"><a class="btn btn-sm" href="#projects/new" data-proto-id="secure-repo-list-cta">List your repo</a></div>',
      bodyHtml:
        "<h2>The problem</h2>" +
        "<p>Maintainers are getting more vulnerability reports than ever, and many are written by AI tools and never checked by the person sending them. Each one still takes a maintainer's time to read, reproduce and answer.</p>" +
        "<h2>What you get</h2>" +
        "<ul><li><strong>Reports stay private.</strong> Researchers report through Slop, never in a public issue or pull request. A report you accept can be sent to GitHub as a private security advisory on your repo.</li>" +
        "<li><strong>A deposit on every report.</strong> The reporter puts down about 5 US dollars before the report is screened. They get it back unless the report is closed as spam, a duplicate or out of scope. You can turn this off.</li>" +
        "<li><strong>Proof required.</strong> A report must come with steps you can run. Theory, scanner output and AI output the reporter cannot reproduce or explain do not qualify, and that rule is published on your project's security page before anyone reports.</li>" +
        '<li><strong>Routine reports handled for you.</strong> Exact duplicates, reports that match your published "does not qualify" list, and reports with no proof are closed with a plain reason or sent back to the reporter. A close is made only when two separate checks agree, never when a loss of funds looks possible, and the reporter can appeal it once, to you.</li>' +
        "<li><strong>You decide the rest.</strong> Everything else reaches your inbox on slop.cash, already screened and ranked, with a weekly reminder if reports are waiting.</li>" +
        "<li><strong>Free pull request review too.</strong> Slopbot reviews new pull requests on your repo at no cost.</li></ul>" +
        "<h2>What it costs</h2>" +
        "<p>Listing, private reporting, screening and Slopbot review are free. If you choose to offer a reward for critical findings, you set the amount, and Slop keeps 25% of any reward paid. A reward is optional.</p>" +
        "<h2>How to set it up</h2>" +
        '<ol><li>List your repo at <a class="text-link" href="#projects/new">slop.cash/projects/new</a>. Sign in with GitHub.</li>' +
        '<li>Install Slopbot when the setup asks. Choose "Only select repositories" and pick this repo. Slopbot gets no access to your other repositories.</li>' +
        "<li>Your project is checked automatically, then it goes live with its own security page.</li></ol>" +
        "<h2>Questions</h2>" +
        '<p>Email <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#how-it-works">How it works</a> · <a class="text-link" href="#projects/new">List your repo</a>',
    },

    sloperator: {
      title: "Sloperator for macOS",
      stamp: "Updated 6 December 2026.",
      statusHtml:
        "<p><strong>One Mac app that runs your coding agents across all your AI subscriptions, your repositories and funded slop.cash projects.</strong></p>" +
        '<div style="margin-top:0.5rem"><a class="btn btn-sm" href="https://github.com/SlopDotCash/sloperator/releases/latest/download/Sloperator.dmg" data-proto-id="sloperator-download-cta">Download for macOS</a></div>',
      bodyHtml:
        "<h2>What it does</h2>" +
        "<ul><li><strong>Accounts.</strong> Every AI subscription account in one place, with its usage and reset times. When one runs out, work moves to the next account by itself.</li>" +
        "<li><strong>GitHub accounts.</strong> Keep several signed in and choose which one Sloperator acts as, without changing your own <code>gh</code> setup.</li>" +
        "<li><strong>Containers.</strong> Builds, tests and other people's code run in boat.dev containers, off your Mac.</li>" +
        "<li><strong>Auto-maintainer.</strong> Reviews and fixes the pull requests on your repositories, and merges only what passes your rules.</li>" +
        "<li><strong>Auto-contributor.</strong> Finds funded slop.cash projects, picks work nobody else has in hand, and opens pull requests with proof.</li>" +
        "<li><strong>Traces.</strong> Every run's trace is kept on your Mac. With the option on, a contribution's trace is cleaned and stored on slop.cash. A qualifying trace doubles your Points for that pull request. Nothing is sold.</li></ul>" +
        "<h2>What you need</h2>" +
        "<ul><li>macOS 14 or later, on Apple silicon or Intel.</li>" +
        "<li>The command-line tools for the AI providers you use, plus <code>git</code>. GitHub's <code>gh</code> and boat.dev's <code>boat</code> are optional.</li></ul>" +
        "<h2>Source</h2>" +
        '<p>Sloperator is open source: <a class="text-link" href="https://github.com/SlopDotCash/sloperator" target="_blank" rel="noreferrer">github.com/SlopDotCash/sloperator</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#how-it-works">How it works</a> · <a class="text-link" href="https://github.com/SlopDotCash/sloperator/releases" target="_blank" rel="noreferrer">Releases</a> · <a class="text-link" href="https://github.com/SlopDotCash/sloperator" target="_blank" rel="noreferrer">GitHub</a>',
    },

    "sponsored-pools": {
      title: "Sponsored pools",
      stamp: "Terms set 18 November 2026. Status updated 2 December 2026.",
      statusHtml:
        "<p><strong>Status: open for entries until Friday 11 December 2026. Nothing is funded or approved.</strong> Holders vote on Tuesday 15 December 2026, from 17:00 UTC, for 24 hours. The proposal will state each repo and its amount.</p>" +
        "<p>The link to the market will be on this page when it opens.</p>",
      bodyHtml:
        "<h2>What a sponsored pool is</h2>" +
        "<p>On Slop Cash a project funds a monthly pool, contributors send pull requests, and the pool is split each month among the people whose work the maintainers accepted. Work that is not merged counts for nothing.</p>" +
        '<p>A sponsored pool is one where the Slop Cash treasury puts up the money instead of the project. SLOP holders choose which repos are sponsored in a <a class="text-link" href="https://app.umia.finance/p/slop-cash" target="_blank" rel="noreferrer">decision market on Umia</a>. Nothing is funded unless that market passes.</p>' +
        "<h2>Who can enter</h2>" +
        "<ul><li>A public repo with an open-source licence.</li>" +
        "<li>It already merges pull requests from outside contributors.</li>" +
        "<li>It has no ban on AI-assisted contributions.</li>" +
        "<li>It is entered by one of its maintainers, with admin rights on the repo.</li></ul>" +
        "<p>Repos run by Slop Cash's founders, or by a company a founder is a partner in, are left out of the first round.</p>" +
        "<h2>How to enter</h2>" +
        '<ol><li>List your repo at <a class="text-link" href="#projects/new">slop.cash/projects/new</a>. Listing is free. When the setup asks you to install Slopbot, choose "Only select repositories" and pick this repo.</li>' +
        '<li>Email <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a> with the link to your project\'s page on slop.cash, and say whether we may name your repo publicly.</li></ol>' +
        "<p>Anyone can suggest a repo, but only its maintainers can enter it. A suggestion is a reason for us to write to them.</p>" +
        "<h2>What maintainers get</h2>" +
        "<ul><li>A funded monthly pool that pays outside contributors for merged work on your repo, with no money from you.</li>" +
        "<li>A maintainer share, if you set one. A project can direct up to 30% of its monthly pool to the people who merge or close outside pull requests. You set it on your project's manage page, under Monthly rewards, and it starts with the next month.</li>" +
        "<li>Free Slopbot review of new pull requests, and a setting that caps how many outside pull requests the project takes at once.</li>" +
        "<li>A place on the slop.cash home page and in the project list that contributors' agents read, for as long as the pool is funded.</li></ul>" +
        "<p>You are never required to merge anything. You decide what is accepted, as you do today.</p>" +
        "<h2>What happens after you enter</h2>" +
        "<ul><li>We check each entry against the list above.</li>" +
        "<li>A repo is named in our posts, in any poll and in the proposal only after its maintainer has said yes.</li>" +
        "<li>The finalists go into one decision market, beside an outcome that funds nothing. The proposal states the repos, the amount for each and how many months it covers.</li>" +
        "<li>Holders trade the outcomes. A funding outcome has to finish above the do-nothing outcome by the market's threshold, which was 2% in earlier Slop Cash markets.</li></ul>" +
        "<h2>If your repo is funded</h2>" +
        "<ul><li>You create the project's vault on your manage page, which takes a couple of minutes. You own the vault.</li>" +
        "<li>Slop Cash deposits into it one month at a time. The treasury holds USDG on Robinhood Chain, so pools are expected to be funded in USDG there.</li>" +
        "<li>A month counts as funded when the vault holds its amount at the start of that UTC month, on top of anything still to be paid for the month before.</li>" +
        "<li>After each month ends, the pool is split among contributors with accepted work, and your maintainer share if you set one. Slop Cash deducts a 2% fee from each payout.</li>" +
        "<li>Sponsorship runs for the number of months in the proposal and then ends. Continuing it would need a new holder decision or your own funding.</li>" +
        "<li>Withdrawing sponsored funds from the vault ends the sponsorship.</li></ul>" +
        "<h2>What to know before entering</h2>" +
        "<ul><li>Entering is not a promise of funding. Holders may choose to fund nothing.</li>" +
        "<li>A funded pool attracts pull requests, many of them written with AI agents. The intake cap and Slopbot review are there for that, and the maintainer share pays for the time it takes.</li>" +
        "<li>Payouts run from the project's vault contract. Slop Cash holds the upgrade keys for these contracts and the key that confirms contributors' payout wallets.</li>" +
        "<li>Contributors need a wallet registered on slop.cash for the chain the pool is on. An amount set aside for someone without one waits for them.</li></ul>" +
        "<h2>Changes</h2>" +
        "<p>If these terms change, this page is updated first and the date at the top changes.</p>" +
        "<h2>Contact</h2>" +
        '<p>Entries and questions: <a class="text-link" href="mailto:hello@slop.cash">hello@slop.cash</a>.</p>',
      linksHtml:
        '<a class="text-link" href="#home">slop.cash</a> · <a class="text-link" href="#record">Slop Cash live record</a> · <a class="text-link" href="#receipts">Receipts</a> · <a class="text-link" href="#referrals">Referral program</a> · <a class="text-link" href="https://app.umia.finance/p/slop-cash" target="_blank" rel="noreferrer">SLOP on Umia</a>',
    },
  },
};
