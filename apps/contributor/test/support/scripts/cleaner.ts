// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

export async function theSessionCleanerRedactsIncomingWebhookUrls(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const webhook = (host: string, ...path: ReadonlyArray<string>): string => `https://${host}/${path.join("/")}`;
  const slackService = webhook("hooks.slack.com", "services", "T00000000", "B00000000", "XXXXXXXXXXXXXXXXXXXXXXXX");
  const slackWorkflow = webhook("hooks.slack.com", "workflows", "T00000000", "A00000000", "00000000000000000000000000000000");
  const slackTrigger = webhook("hooks.slack.com", "triggers", "1234567890123", "1234567890123abcdef");
  const discord = webhook("discord.com", "api", "webhooks", "123456789012345678", "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_");
  const discordApp = webhook("discordapp.com", "api", "webhooks", "123456789012345678", "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  const zapier = webhook("hooks.zapier.com", "hooks", "catch", "123456", "abcdef");
  const webhookDocs = "See https://api.slack.com/messaging/webhooks and https://discord.com/developers/docs/resources/webhook";
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `post to ${slackService}` },
    { kind: "tool_call", tool: "shell", args: { command: `curl -d '{}' ${slackWorkflow}` } },
    { kind: "tool_result", tool: "shell", text: `{"webhook":"${discord}"}` },
    { kind: "tool_result", tool: "shell", text: `${discordApp} ${zapier}` },
    { kind: "assistant", text: `fired by ${slackTrigger}` },
    { kind: "tool_result", tool: "shell", text: webhookDocs },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [slackService, slackWorkflow, slackTrigger, discord, discordApp, zapier]) expect(serialized).not.toContain(secret);
  expect(serialized).toContain(webhookDocs);
  expect(counts).toEqual({ CREDENTIAL: 6 });
}
