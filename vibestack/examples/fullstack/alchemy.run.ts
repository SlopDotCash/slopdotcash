import path from "node:path";
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Alchemy from "alchemy";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as Schedule from "effect/Schedule";
import {
  type HashedAssetDirectory,
  assertStageGuard,
  hashAssetDirectory,
  resolveAlchemyStateLayer,
  resolveStage,
  workerOnlyProviders,
} from "vibestack/alchemy";
import type { TodoRoom } from "./deploy/worker.ts";
import { eventsRoute, instances } from "./gen/server.ts";

const webDir = path.resolve(import.meta.dirname, "dist/web");
const endpointPaths = new Set(instances.Endpoint.map((endpoint) => endpoint.path));

const makeFullstackWorker = (webAssets: HashedAssetDirectory) =>
  Workers.Worker("FullstackTodoWorker", {
    main: "./deploy/worker.ts",
    workersDev: true,
    assets: {
      directory: webAssets.directory,
      hash: webAssets.hash,
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", ...[...endpointPaths].filter((route) => !route.startsWith("/api/"))],
    },
    env: {
      ROOM: Workers.DurableObject<TodoRoom>("TodoRoom", {
        className: "TodoRoom",
      }),
    },
  });

export type FullstackWorkerEnv = Workers.InferEnv<ReturnType<typeof makeFullstackWorker>>;

const requestJson = (url: string, method: "GET" | "POST" | "DELETE", body?: unknown) =>
  Effect.gen(function* () {
    const response =
      method === "GET"
        ? yield* HttpClient.get(url)
        : method === "DELETE"
          ? yield* HttpClient.del(url)
          : yield* HttpClient.post(url, { body: HttpBody.jsonUnsafe(body) });
    const data = yield* response.json;
    return { status: response.status, data };
  });

const requestText = (url: string) =>
  Effect.gen(function* () {
    const response = yield* HttpClient.get(url);
    return { status: response.status, text: yield* response.text };
  });

const VerifyFullstackDeploy = Alchemy.Action(
  "VerifyFullstackDeploy",
  (input: { url: string; workerName: string }) =>
    Effect.gen(function* () {
      const base = input.url.replace(/\/$/, "");
      const health = yield* requestJson(`${base}/api/health`, "GET").pipe(
        Effect.filterOrFail(
          (res) => res.status === 200,
          (res) => new Error(`health returned ${res.status}`),
        ),
        Effect.retry({
          schedule: Schedule.exponential("250 millis"),
          times: 12,
        }),
      );
      const spa = yield* requestText(`${base}/`);
      if (spa.status !== 200 || !spa.text.includes("<div id=\"root\">")) {
        return yield* Effect.fail(new Error(`SPA root check failed: status=${spa.status}`));
      }
      const room = `smoke-${Date.now()}`;
      const eventsUrl = `${base}${eventsRoute.path}?room=${encodeURIComponent(room)}`;
      return yield* Effect.gen(function* () {
        const created = yield* requestJson(eventsUrl, "POST", {
          type: "request",
          client: "smoke",
          seq: 1,
          op: { tag: "Create", id: "t1", title: "Verify Alchemy deploy" },
        });
        const createdBody = created.data as { readonly ok?: boolean; readonly version?: number };
        if (created.status !== 200 || createdBody.ok !== true || createdBody.version !== 1) {
          return yield* Effect.fail(new Error(`create todo failed: ${JSON.stringify(createdBody)}`));
        }
        const toggled = yield* requestJson(eventsUrl, "POST", {
          type: "request",
          client: "smoke",
          seq: 2,
          op: { tag: "SetDone", id: "t1", done: true },
        });
        const toggledBody = toggled.data as {
          readonly ok?: boolean;
          readonly version?: number;
          readonly todos?: readonly { readonly id: string; readonly done: boolean }[];
        };
        if (
          toggled.status !== 200 ||
          toggledBody.ok !== true ||
          toggledBody.version !== 2 ||
          toggledBody.todos?.[0]?.done !== true
        ) {
          return yield* Effect.fail(new Error(`toggle todo failed: ${JSON.stringify(toggledBody)}`));
        }
        return {
          verified: true,
          healthStatus: health.status,
          spaStatus: spa.status,
          finalVersion: toggledBody.version,
        };
      }).pipe(
        Effect.ensuring(
          Effect.ignore(requestJson(`${base}/api/smoke?room=${encodeURIComponent(room)}`, "DELETE")),
        ),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
);

const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const state = await resolveAlchemyStateLayer<State>({
  from: import.meta.url,
  defaultPrefix: "alchemy/vibestack-fullstack/",
});

export default Alchemy.Stack(
  "VibestackFullstackExample",
  {
    providers,
    state,
  },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageName = yield* Alchemy.Stage;
    const stageTarget = resolveStage({ stage: stageName, cwd: import.meta.dirname });
    assertStageGuard(stageTarget, {});
    const webAssets = hashAssetDirectory(webDir);
    const worker = yield* makeFullstackWorker(webAssets).pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) {
      return {
        url: worker.url.as<string>(),
        workerName: worker.workerName,
        verified: false,
      };
    }
    const verification = yield* VerifyFullstackDeploy({
      url: worker.url.as<string>(),
      workerName: worker.workerName,
    });
    return {
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      verified: verification.verified,
    };
  }),
);
