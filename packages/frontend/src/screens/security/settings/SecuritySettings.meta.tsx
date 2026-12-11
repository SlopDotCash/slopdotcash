import { deploymentOrigins } from "@repo/platform/config";
import { Effect, Layer, ManagedRuntime, Stream } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { Deployment } from "../../../platform/config.vibe";
import { Session } from "../../../session/session.vibe";
import type { SecuritySettingsProps } from "./SecuritySettings.tsx";

const view = {
  status: "signedIn" as const,
  session: { githubId: "1", githubLogin: "octocat", admin: false },
};
const runtime = ManagedRuntime.make(
  Layer.mergeAll(
    Layer.succeed(Deployment, {
      tier: "production",
      origins: deploymentOrigins("production"),
      pageOrigin: "https://slop.cash",
      localBackendOrigin: undefined,
      loginHref: (next) => Effect.succeed(`/login?next=${encodeURIComponent(next)}`),
    }),
    Layer.succeed(Session, {
      changes: Stream.make(view),
      view: () => Effect.succeed(view),
      current: () => Effect.succeed(view.session),
      refresh: () => Effect.succeed({ view, current: true }),
      clear: () => Effect.void,
    }),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify({ viewer: { githubId: view.session.githubId }, canManageBounty: false }), { status: 200, headers: { "content-type": "application/json" } }),
          ),
        ),
      ),
    ),
  ),
) as unknown as PageRuntime;
const onPublished = fn();

export const meta: ComponentMeta<SecuritySettingsProps> = {
  args: { runtime, projectId: "acme-vault", onPublished },
  examples: { FragmentReopen: {} },
  play: {
    // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
    FragmentReopen: async () => {
      const toggle = await screen.findByRole("button", { name: "Manage security bounty" });
      await userEvent.click(toggle);
      await userEvent.click(toggle);
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      try {
        window.location.hash = "security-settings";
        await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "true"));
        await expect(await screen.findByText("Only the current project steward or a repository administrator can manage this bounty.")).toBeVisible();
      } finally {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    },
  },
};
