import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import {
  assertStageGuard,
  resolveAlchemyStateLayer,
  resolveStage,
  workerOnlyProviders,
} from "vibestack/alchemy";
import { maxActions, type Actor } from "./gen/assistant.ts";
import type { AssistantDO } from "./deploy/worker.ts";

const makeSenderTokens = Effect.all({
  Person: Alchemy.makeRandom("PersonToken"),
  Agent: Alchemy.makeRandom("AgentToken"),
  World: Alchemy.makeRandom("WorldToken"),
} satisfies Record<Actor, unknown>);

type SenderTokens = Effect.Success<typeof makeSenderTokens>;

const assistantWorker = (tokens: SenderTokens) =>
  Workers.Worker("AssistantWorker", {
    main: "./deploy/worker.ts",
    workersDev: true,
    env: {
      ASSISTANT: Workers.DurableObject<AssistantDO>("AssistantDO", {
        className: "AssistantDO",
      }),
      SENDER_TOKENS: Output.all(tokens.Person, tokens.Agent, tokens.World).pipe(
        Output.map(([person, agent, world]) =>
          Redacted.make(
            JSON.stringify({
              [Redacted.value(person)]: "Person",
              [Redacted.value(agent)]: "Agent",
              [Redacted.value(world)]: "World",
            }),
          ),
        ),
      ),
    },
  });

export type AssistantWorkerEnv = Workers.InferEnv<ReturnType<typeof assistantWorker>>;

const requestTextAndJson = (
  url: string,
  method: "GET" | "POST" | "DELETE",
  options: { readonly body?: unknown; readonly token?: Redacted.Redacted<string> } = {},
) =>
  Effect.gen(function* () {
    const headers = options.token ? { authorization: `Bearer ${Redacted.value(options.token)}` } : {};
    const response =
      method === "GET"
        ? yield* HttpClient.get(url, { headers })
        : method === "DELETE"
          ? yield* HttpClient.del(url, { headers })
          : yield* HttpClient.post(url, {
              body: HttpBody.jsonUnsafe(options.body),
              headers,
            });
    const text = yield* response.text;
    return { status: response.status, text, data: JSON.parse(text) as unknown };
  });

const VerifyAssistantDeploy = Alchemy.Action(
  "VerifyAssistantDeploy",
  (input: {
    url: string;
    workerName: string;
    personToken: Redacted.Redacted<string>;
    agentToken: Redacted.Redacted<string>;
    worldToken: Redacted.Redacted<string>;
  }) =>
    Effect.gen(function* () {
      const base = input.url.replace(/\/$/, "");
      const health = yield* requestTextAndJson(`${base}/api/health`, "GET").pipe(
        Effect.filterOrFail(
          (res) => res.status === 200,
          (res) => new Error(`health returned ${res.status}`),
        ),
        Effect.retry({
          schedule: Schedule.exponential("250 millis"),
          times: 12,
        }),
      );
      const secret = "4242-SECRET-CARD-9999";
      const session = `smoke-${Date.now()}`;
      const hearUrl = `${base}/api/hear?session=${encodeURIComponent(session)}`;
      const stateUrl = `${base}/api/state?session=${encodeURIComponent(session)}`;
      return yield* Effect.gen(function* () {
        const unsigned = yield* requestTextAndJson(hearUrl, "POST", { body: { said: "begin" } });
        const unauthState = yield* requestTextAndJson(stateUrl, "GET");
        const claimed = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.personToken,
          body: { said: "begin", by: "Person" },
        });
        const spoofedWorld = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.personToken,
          body: { said: "begin", page: "Genuine", bills: [42], choices: ["Lookup"] },
        });
        const crossSender = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.worldToken,
          body: { saveCard: secret },
        });
        const savedAndBegun = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.personToken,
          body: { saveCard: secret, said: "begin" },
        });
        const loaded = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.worldToken,
          body: { event: { type: "load", page: "Genuine" } },
        });
        const lookup = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.agentToken,
          body: { event: { type: "choose", choice: "Lookup" } },
        });
        const replied = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.worldToken,
          body: { event: { type: "reply", request: 1, amount: 42 } },
        });
        const reviewed = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.agentToken,
          body: { event: { type: "choose", choice: "Review" } },
        });
        const finished = yield* requestTextAndJson(hearUrl, "POST", {
          token: input.agentToken,
          body: { event: { type: "choose", choice: "Finish" } },
        });
        const stateRes = yield* requestTextAndJson(stateUrl, "GET", { token: input.personToken });
        if (savedAndBegun.text.includes(secret) || stateRes.text.includes(secret)) {
          return yield* Effect.fail(new Error("secret card leaked in HTTP response"));
        }
        const stateBody = stateRes.data as {
          readonly budget?: number;
          readonly phase?: string;
          readonly cardSaved?: boolean;
        };
        if (
          unsigned.status !== 401 ||
          unauthState.status !== 401 ||
          claimed.status !== 400 ||
          spoofedWorld.status !== 403 ||
          crossSender.status !== 409 ||
          savedAndBegun.status !== 200 ||
          loaded.status !== 200 ||
          lookup.status !== 200 ||
          replied.status !== 200 ||
          reviewed.status !== 200 ||
          finished.status !== 200 ||
          stateRes.status !== 200 ||
          stateBody.cardSaved !== true ||
          typeof stateBody.budget !== "number" ||
          stateBody.budget < 0 ||
          stateBody.budget > maxActions ||
          stateBody.phase === "Planning"
        ) {
          return yield* Effect.fail(new Error(`unexpected assistant state: ${stateRes.text}`));
        }
        return {
          verified: true,
          healthStatus: health.status,
          budgetRemaining: stateBody.budget,
          phase: stateBody.phase,
        };
      }).pipe(
        Effect.ensuring(
          Effect.ignore(requestTextAndJson(stateUrl, "DELETE", { token: input.personToken })),
        ),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
);

const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const state = await resolveAlchemyStateLayer<State>({
  from: import.meta.url,
  defaultPrefix: "alchemy/vibestack-assistant/",
});

export default Alchemy.Stack(
  "VibestackAssistantExample",
  {
    providers,
    state,
  },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageName = yield* Alchemy.Stage;
    const stageTarget = resolveStage({ stage: stageName, cwd: import.meta.dirname });
    assertStageGuard(stageTarget, {});
    const senderTokens = yield* makeSenderTokens;
    const worker = yield* assistantWorker(senderTokens).pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) {
      return {
        url: worker.url.as<string>(),
        workerName: worker.workerName,
        verified: false,
        senderTokens,
      };
    }
    const verification = yield* VerifyAssistantDeploy({
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      personToken: senderTokens.Person,
      agentToken: senderTokens.Agent,
      worldToken: senderTokens.World,
    });
    return {
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      verified: verification.verified,
      senderTokens,
    };
  }),
);
