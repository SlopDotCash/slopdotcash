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
import type { TrackerDO } from "./deploy/worker.ts";

const SenderTokens = Effect.all({
  ana: Alchemy.makeRandom("AnaToken"),
  clock: Alchemy.makeRandom("ClockToken"),
  notifier: Alchemy.makeRandom("NotifierToken"),
  sheet: Alchemy.makeRandom("SheetToken"),
});

type SenderTokens = Effect.Success<typeof SenderTokens>;

const DashboardWorker = (tokens: SenderTokens) =>
  Workers.Worker("DashboardWorker", {
    main: "./deploy/worker.ts",
    workersDev: true,
    env: {
      TRACKER: Workers.DurableObject<TrackerDO>("TrackerDO", {
        className: "TrackerDO",
      }),
      SENDER_TOKENS: Output.map(
        Output.all(tokens.ana, tokens.clock, tokens.notifier, tokens.sheet),
        ([ana, clock, notifier, sheet]) =>
          Redacted.make(
            JSON.stringify({
              [Redacted.value(ana)]: "ana",
              [Redacted.value(clock)]: "clock",
              [Redacted.value(notifier)]: "notifier",
              [Redacted.value(sheet)]: "sheet",
            }),
          ),
      ),
    },
  });

export type DashboardWorkerEnv = Workers.InferEnv<ReturnType<typeof DashboardWorker>>;

const requestJson = (
  url: string,
  options?: {
    readonly method?: "GET" | "POST" | "DELETE";
    readonly token?: Redacted.Redacted<string>;
    readonly body?: unknown;
  },
) =>
  Effect.gen(function* () {
    const method = options?.method ?? (options?.body !== undefined ? "POST" : "GET");
    const headers = options?.token === undefined ? {} : { authorization: `Bearer ${Redacted.value(options.token)}` };
    const response =
      method === "GET"
        ? yield* HttpClient.get(url, { headers })
        : method === "DELETE"
          ? yield* HttpClient.del(url, { headers })
          : yield* HttpClient.post(url, {
              body: HttpBody.jsonUnsafe(options?.body),
              headers,
            });
    const data = yield* response.json;
    return { status: response.status, data };
  });

const VerifyDashboardDeploy = Alchemy.Action(
  "VerifyDashboardDeploy",
  (input: { url: string; workerName: string; tokens: Record<keyof SenderTokens, Redacted.Redacted<string>> }) =>
    Effect.gen(function* () {
      const base = input.url.replace(/\/$/, "");
      const health = yield* requestJson(`${base}/api/health`).pipe(
        Effect.filterOrFail(
          (res) => res.status === 200,
          (res) => new Error(`health returned ${res.status}`),
        ),
        Effect.retry({
          schedule: Schedule.exponential("250 millis"),
          times: 12,
        }),
      );
      const { ana, clock, notifier } = input.tokens;
      const room = `smoke-${Date.now()}`;
      const endpoint = `${base}/api/events?room=${encodeURIComponent(room)}`;

      return yield* Effect.gen(function* () {
        const anonymous = yield* requestJson(endpoint, { body: { event: { type: "create" } } });
        if (anonymous.status !== 401) {
          return yield* Effect.fail(new Error(`unsigned create returned ${anonymous.status}, not 401`));
        }
        const created = yield* requestJson(endpoint, { token: ana, body: { event: { type: "create" } } });
        if (created.status !== 200) {
          return yield* Effect.fail(new Error(`create failed with ${created.status}`));
        }
        const assigned = yield* requestJson(endpoint, {
          token: ana,
          body: { event: { type: "addOwner", id: 1, owner: "ben" } },
        });
        if (assigned.status !== 200) {
          return yield* Effect.fail(new Error(`addOwner failed with ${assigned.status}`));
        }
        for (let i = 0; i < 3; i += 1) {
          const ticked = yield* requestJson(endpoint, { token: clock, body: { event: { type: "tick" } } });
          if (ticked.status !== 200) {
            return yield* Effect.fail(new Error(`tick failed with ${ticked.status}`));
          }
        }
        const firstNotify = yield* requestJson(endpoint, { token: notifier, body: { event: { type: "notify" } } });
        const firstBody = firstNotify.data as { readonly out?: readonly unknown[] };
        if (firstNotify.status !== 200 || !Array.isArray(firstBody.out) || firstBody.out.length === 0) {
          return yield* Effect.fail(
            new Error(`expected first notify to emit notes, got ${JSON.stringify(firstBody)}`),
          );
        }
        const secondNotify = yield* requestJson(endpoint, { token: notifier, body: { event: { type: "notify" } } });
        const secondBody = secondNotify.data as { readonly out?: readonly unknown[] };
        if (secondNotify.status !== 200 || !Array.isArray(secondBody.out) || secondBody.out.length !== 0) {
          return yield* Effect.fail(
            new Error(`expected duplicate notify to emit 0 notes, got ${JSON.stringify(secondBody)}`),
          );
        }
        return {
          verified: true,
          healthStatus: health.status,
          emittedFirst: firstBody.out.length,
          emittedSecond: secondBody.out.length,
        };
      }).pipe(
        Effect.ensuring(
          Effect.ignore(
            requestJson(`${base}/api/state?room=${encodeURIComponent(room)}`, { method: "DELETE", token: ana }),
          ),
        ),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
);

const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const state = await resolveAlchemyStateLayer<State>({
  from: import.meta.url,
  defaultPrefix: "alchemy/vibestack-dashboard/",
});

export default Alchemy.Stack(
  "VibestackDashboardExample",
  {
    providers,
    state,
  },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageName = yield* Alchemy.Stage;
    const stageTarget = resolveStage({ stage: stageName, cwd: import.meta.dirname });
    assertStageGuard(stageTarget, {});
    const senderTokens = yield* SenderTokens;
    const worker = yield* DashboardWorker(senderTokens).pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) {
      return {
        url: worker.url.as<string>(),
        workerName: worker.workerName,
        verified: false,
        senderTokens,
      };
    }
    const verification = yield* VerifyDashboardDeploy({
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      tokens: senderTokens,
    });
    return {
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      verified: verification.verified,
      senderTokens,
    };
  }),
);
