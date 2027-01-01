// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"; spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"; spec/contributor/mcpServer.md, "check_points answers only the caller's own reward weights, this month provisional and one closed month as its verified ledger shows it"; spec/contributor/agentKey.md, "An agent key that fails never falls back to the session cookie, and the refusal says where to get one"
import { Schema } from "effect";
import type { PaymentsAccount } from "@repo/ports/settlement";
import { type McpTool, mcpClaimStatus } from "../../gen/contributor__mcpServer.ts";

type ProjectSlug = string & { readonly __brand: "ProjectSlug" };

const projectSlugPattern = /^[a-z0-9](?:[a-z0-9-]{0,41}[a-z0-9])?$/u;

/** @throws {never} */
export function isProjectSlug(input: string): input is ProjectSlug {
  return projectSlugPattern.test(input);
}

export const mcpPath = "/mcp" as const;
export const mcpBodyLimitBytes = 16 * 1024;

const supportedProtocolVersions = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const defaultProtocolVersion = "2025-03-26" as const;

export const mcpServerInfo = {
  name: "slop-cash",
  version: "1.0.0",
} as const;

export const mcpInstructions =
  "Use find_funded_work to list cleared, funded Slop projects; use get_project_skill to fetch a project's rendered SKILL.md and install guide; use check_earnings to inspect your awards and claim status and check_points to read your accepted-work Points this month and for one closed month. The last two need a personal agent key (Settings, Agent access) sent as a Bearer token, or a contributor session.";

/** @throws {never} */
export function authenticationRequired(origin: string): string {
  return `Authentication required: send a personal agent key as Authorization: Bearer <key>. Create one under Settings, Agent access at ${origin}/account#agent-access.`;
}

const JsonRpcIdSchema = Schema.Union([Schema.String, Schema.Finite]);
export type JsonRpcId = typeof JsonRpcIdSchema.Type;

export const JsonRpcRequest = Schema.Struct({
  jsonrpc: Schema.Literal("2.0"),
  id: Schema.optionalKey(Schema.NullOr(JsonRpcIdSchema)),
  method: Schema.String,
  params: Schema.optionalKey(Schema.Unknown),
});

export const InitializeParams = Schema.Struct({
  protocolVersion: Schema.optionalKey(Schema.String),
  capabilities: Schema.optionalKey(Schema.Unknown),
  clientInfo: Schema.optionalKey(Schema.Unknown),
});

export const ToolsCallParams = Schema.Struct({
  name: Schema.String,
  arguments: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  _meta: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
});

export const EmptyToolArgs = Schema.Record(Schema.String, Schema.Never);

const SkillRole = Schema.Literals(["contributor", "reviewer"]);
const SkillClient = Schema.Literals(["codex", "claude-code", "cursor", "hermes", "manual"]);

const periodPattern = /^[0-9]{4}-(0[1-9]|1[0-2])$/u;

export const CheckPointsArgs = Schema.Struct({
  period: Schema.optionalKey(Schema.String.check(Schema.isPattern(periodPattern))),
});

export const GetProjectSkillArgs = Schema.Struct({
  projectId: Schema.String.check(Schema.isPattern(projectSlugPattern)),
  role: Schema.optionalKey(SkillRole),
  client: Schema.optionalKey(SkillClient),
});

interface McpToolDefinition {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly annotations: {
    readonly readOnlyHint: true;
    readonly destructiveHint: false;
    readonly idempotentHint: true;
    readonly openWorldHint: false;
  };
}

export const paysInChoices = ["stablecoin", "project-token", "external-prize", "security-award"] as const;

export const FindFundedWorkArgs = Schema.Struct({ paysIn: Schema.optionalKey(Schema.Literals(paysInChoices)) });

export const mcpTools: ReadonlyArray<McpToolDefinition> = [
  {
    name: "find_funded_work",
    title: "Find funded work",
    description:
      "List cleared, active, funded Slop projects with published skills and open intake, matching /.well-known/slop/projects.json. Each row says what it pays in; pass paysIn to keep one kind.",
    inputSchema: {
      type: "object",
      properties: {
        paysIn: {
          type: "string",
          enum: [...paysInChoices],
          description: "Optional. Keep only projects that pay in this: a stablecoin pool, a project-token pool, an outside prize or a paid security program.",
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_project_skill",
    title: "Get project skill",
    description:
      "Fetch a cleared project's rendered SKILL.md and verified install instructions for a coding agent client.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          pattern: "^[a-z0-9](?:[a-z0-9-]{0,41}[a-z0-9])?$",
          description: "The Slop project identifier (slug), such as the project_id from find_funded_work.",
        },
        role: {
          type: "string",
          enum: ["contributor", "reviewer"],
          default: "contributor",
          description: "Which generated project skill role to fetch.",
        },
        client: {
          type: "string",
          enum: ["codex", "claude-code", "cursor", "hermes", "manual"],
          default: "manual",
          description: "Target coding agent client for the install command and guide.",
        },
      },
      required: ["projectId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "check_earnings",
    title: "Check earnings",
    description:
      "Return the signed-in contributor's awards, wallets, balances, and whether each award is claimed, reserved, or paid. Requires a personal agent key or contributor session.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "check_points",
    title: "Check Points",
    description:
      "Return your own accepted-work Points for the current UTC month (provisional) and one closed month (closed when every project's ledger is verified, otherwise incomplete with the unverified projects named), each by project, and when the journal was generated. A closed month can still change until settlement freezes it. Requires a personal agent key or contributor session.",
    inputSchema: {
      type: "object",
      properties: {
        period: {
          type: "string",
          pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$",
          description: "A closed UTC month as YYYY-MM. Defaults to the latest closed month.",
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

/** @throws {never} */
export function negotiateProtocolVersion(requested: string | undefined): string {
  if (requested !== undefined && supportedProtocolVersions.some((version) => version === requested)) {
    return requested;
  }
  return defaultProtocolVersion;
}

/** @throws {never} */
export function parseToolName(name: string): McpTool {
  switch (name) {
    case "find_funded_work":
      return "FindFundedWork";
    case "get_project_skill":
      return "GetProjectSkill";
    case "check_earnings":
      return "CheckEarnings";
    case "check_points":
      return "CheckPoints";
    default:
      return "UnknownTool";
  }
}

interface AwardSummary {
  readonly kind: "payment" | "monthly_award";
  readonly id: string | null;
  readonly projectId: string;
  readonly period: string | null;
  readonly chain: string;
  readonly network: string;
  readonly assetAddress: string;
  readonly assetDecimals: number;
  readonly grossBase: string;
  readonly feeBase: string;
  readonly netBase: string;
  readonly state: string;
  readonly deliveryState: string | null;
  readonly claimed: boolean;
  readonly claimStatus: string;
  readonly transactionId: string | null;
}

interface EarningsReport {
  readonly githubUserId: string;
  readonly awards: ReadonlyArray<AwardSummary>;
  readonly wallets: PaymentsAccount["wallets"];
  readonly payments: PaymentsAccount["payments"];
  readonly monthlyAwards: PaymentsAccount["monthlyAwards"];
  readonly balances: PaymentsAccount["balances"];
  readonly directTransfers: PaymentsAccount["directTransfers"];
}

/** @throws {never} */
export function formatEarningsReport(account: PaymentsAccount): EarningsReport {
  const authorizedChains = new Set(
    account.wallets.filter((wallet) => wallet.authorized).map((wallet) => wallet.chain),
  );
  const paymentAwards: ReadonlyArray<AwardSummary> = account.payments.map((payment) => {
    const claimStatus = mcpClaimStatus(
      payment.state === "paid",
      payment.deliveryState,
      payment.walletAuthorization === "automatic-v1" && payment.vault !== "" && payment.network !== "",
      account.wallets.some((wallet) => wallet.chain === payment.chain && wallet.authorized && wallet.publicReuse === true),
    );
    return {
      kind: "payment",
      id: payment.id,
      projectId: payment.projectId,
      period: payment.contributionMonth,
      chain: payment.chain,
      network: payment.network,
      assetAddress: payment.assetAddress,
      assetDecimals: payment.assetDecimals,
      grossBase: payment.grossBase,
      feeBase: payment.feeBase,
      netBase: payment.netBase,
      state: payment.state,
      deliveryState: payment.deliveryState,
      claimed: claimStatus !== "unclaimed",
      claimStatus,
      transactionId: payment.transactionId ?? payment.submittedTransactionId,
    };
  });
  const unreservedAwards: ReadonlyArray<AwardSummary> = account.monthlyAwards.map((award) => ({
    kind: "monthly_award",
    id: null,
    projectId: award.projectId,
    period: award.period,
    chain: award.chain,
    network: award.network,
    assetAddress: award.assetAddress,
    assetDecimals: award.assetDecimals,
    grossBase: award.grossBase,
    feeBase: award.feeBase,
    netBase: award.netBase,
    state: award.state,
    deliveryState: null,
    claimed: authorizedChains.has(award.chain),
    claimStatus: award.state,
    transactionId: null,
  }));
  return {
    githubUserId: account.githubUserId,
    awards: [...paymentAwards, ...unreservedAwards],
    wallets: account.wallets,
    payments: account.payments,
    monthlyAwards: account.monthlyAwards,
    balances: account.balances,
    directTransfers: account.directTransfers,
  };
}

export const jsonRpcErrors = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
  unauthenticated: -32001,
} as const;
