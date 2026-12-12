// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"; spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"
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
  "Use find_funded_work to list cleared, funded Slop projects; use get_project_skill to fetch a project's rendered SKILL.md and install guide; use check_earnings with a contributor session cookie or Bearer token to inspect your awards and claim status.";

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

export const mcpTools: ReadonlyArray<McpToolDefinition> = [
  {
    name: "find_funded_work",
    title: "Find funded work",
    description:
      "List cleared, active, funded Slop projects with published skills and open intake, matching /.well-known/slop/projects.json.",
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
      "Return the signed-in contributor's awards, wallets, balances, and whether each award is claimed, reserved, or paid. Requires a contributor session cookie or Bearer token.",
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
