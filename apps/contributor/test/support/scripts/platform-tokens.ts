// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { expect } from "vitest"
import { templateScripts } from "./fixture.ts"

type Event = Record<string, unknown> & {
  readonly kind: string
  readonly text?: string
  readonly args?: Record<string, string>
}

interface Cleaner {
  cleanEvents(
    events: ReadonlyArray<Event>,
    context: Record<string, unknown>,
  ): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> }
}

export async function theSessionCleanerRedactsPlatformApiTokens(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner
  const vaultService = `hvs.${"A".repeat(24)}`
  const vaultBatch = `hvb_${"B".repeat(96)}`
  const terraformCloud = `${"C".repeat(24)}.atlasv1.${"D".repeat(40)}`
  const atlassian = `ATATT${"E".repeat(52)}=`
  const newRelic = `NRAK-${"F".repeat(27)}`
  const hubspot = `pat-na1-${"0".repeat(8)}-${"1".repeat(4)}-${"2".repeat(4)}-${"3".repeat(4)}-${"4".repeat(12)}`
  const databricks = `dapi${"5".repeat(32)}`
  const supabase = `sbp_${"6".repeat(40)}`
  const wooCommerce = `ck_${"7".repeat(32)}:cs_${"8".repeat(40)}`
  const grafana = `glsa_${"9".repeat(26)}_${"A".repeat(16)}`
  const recoveryWords = "abandon ability able about above absent absorb abstract absurd abuse access accident"
  const seedPhraseDocs = "seed phrase backups are discussed in the contributor guide for wallet safety reasons"
  const platformDocs =
    "Vault tokens start hvs. or hvb., Terraform Cloud tokens contain .atlasv1., New Relic user keys start NRAK-, HubSpot private app tokens start pat- and Grafana service account tokens start glsa_; see https://developer.hashicorp.com/vault/docs/concepts/tokens and https://grafana.com/docs/grafana/latest/administration/service-accounts/"
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true }
  const { events, counts } = cleaner.cleanEvents(
    [
      { kind: "assistant", text: `vault token create returned ${vaultService} for the deploy policy` },
      { kind: "tool_call", tool: "shell", args: { command: `vault login ${vaultBatch}` } },
      { kind: "tool_result", tool: "shell", text: `credentials.tfrc.json holds ${terraformCloud} for app.terraform.io` },
      { kind: "assistant", text: `the Atlassian credential ${atlassian} covers jira and confluence` },
      { kind: "tool_result", tool: "shell", text: `newrelic user key ${newRelic} is valid for account 1234567` },
      { kind: "assistant", text: `HubSpot private app ${hubspot} needs the crm.objects.contacts scope` },
      { kind: "tool_result", tool: "shell", text: `machine dbc-7a3e9c21.cloud.databricks.com login token password ${databricks}` },
      { kind: "assistant", text: `rotate the Supabase personal access token ${supabase} after the migration` },
      {
        kind: "tool_call",
        tool: "shell",
        args: { command: `curl -u ck_2b7d9f1e3a5c7e9b1d3f5a7c9e2b4d6f8a0c1e3f:${wooCommerce} https://shop.example.com/wp-json/wc/v3/orders` },
      },
      { kind: "tool_result", tool: "shell", text: `Grafana Cloud stack ${grafana} is attached to the ci service account` },
      { kind: "tool_result", tool: "shell", text: `{"mnemonic": "${recoveryWords}"}` },
      { kind: "assistant", text: `seed_phrase: ${recoveryWords}` },
      { kind: "tool_call", tool: "shell", args: { command: `WALLET_MNEMONIC="${recoveryWords}"` } },
      { kind: "assistant", text: `passphrase: ${recoveryWords}` },
      { kind: "assistant", text: "passphrase: correcthorsebatterystaple99" },
      { kind: "assistant", text: seedPhraseDocs },
      { kind: "assistant", text: platformDocs },
    ],
    context,
  )
  const serialized = JSON.stringify(events)
  for (const token of [vaultService, vaultBatch, terraformCloud, atlassian, newRelic, hubspot, databricks, supabase, wooCommerce, grafana]) {
    expect(serialized).not.toContain(token)
  }
  expect(serialized).not.toContain(recoveryWords)
  expect(serialized).not.toContain("correcthorsebatterystaple99")
  expect(serialized).toContain(seedPhraseDocs)
  expect(serialized).toContain(platformDocs)
  expect(counts).toEqual({ CREDENTIAL: 15 })
}
