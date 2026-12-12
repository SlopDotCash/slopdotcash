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
import type { OrderBookDO } from "./deploy/worker.ts";

const SenderTokens = Effect.all({
  Shopper: Alchemy.makeRandom("ShopperToken"),
  Staff: Alchemy.makeRandom("StaffToken"),
});

const OrderWorker = (tokens: Effect.Success<typeof SenderTokens>) =>
  Workers.Worker("OrderWorker", {
    main: "./deploy/worker.ts",
    workersDev: true,
    env: {
      ORDER_BOOK: Workers.DurableObject<OrderBookDO>("OrderBookDO", {
        className: "OrderBookDO",
      }),
      SENDER_TOKENS: Output.map(Output.all(tokens.Shopper, tokens.Staff), ([shopper, staff]) =>
        Redacted.make(JSON.stringify({ [Redacted.value(shopper)]: "Shopper", [Redacted.value(staff)]: "Staff" })),
      ),
    },
  });

export type OrderWorkerEnv = Workers.InferEnv<ReturnType<typeof OrderWorker>>;

const requestJson = (
  url: string,
  method: "GET" | "POST" | "DELETE",
  body?: unknown,
  token?: Redacted.Redacted<string>,
) =>
  Effect.gen(function* () {
    const headers = token === undefined ? {} : { authorization: `Bearer ${Redacted.value(token)}` };
    const response =
      method === "GET"
        ? yield* HttpClient.get(url, { headers })
        : method === "DELETE"
          ? yield* HttpClient.del(url, { headers })
          : yield* HttpClient.post(url, {
              body: HttpBody.jsonUnsafe(body),
              headers,
            });
    const data = yield* response.json;
    return { status: response.status, data };
  });

const VerifyOrderDeploy = Alchemy.Action(
  "VerifyOrderDeploy",
  (input: { url: string; workerName: string; shopper: Redacted.Redacted<string> }) =>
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
      const orderId = `smoke-${Date.now()}`;
      const send = ({ type, ...carried }: { type: string; [field: string]: unknown }) =>
        requestJson(`${base}/api/orders/${orderId}/${type}`, "POST", carried, input.shopper);
      return yield* Effect.gen(function* () {
        const anonymous = yield* requestJson(`${base}/api/orders/${orderId}/addItem`, "POST", { qty: 2 });
        if (anonymous.status !== 401) {
          return yield* Effect.fail(new Error(`expected unsigned request rejection 401, got ${anonymous.status}`));
        }
        const added = yield* send({ type: "addItem", qty: 2 });
        if (added.status !== 200) {
          return yield* Effect.fail(new Error(`addItem failed with ${added.status}`));
        }
        const submitted = yield* send({ type: "submit" });
        if (submitted.status !== 200) {
          return yield* Effect.fail(new Error(`submit failed with ${submitted.status}`));
        }
        const overpaid = yield* send({ type: "pay", amount: 15 });
        if (overpaid.status !== 409) {
          return yield* Effect.fail(new Error(`expected overpayment rejection 409, got ${overpaid.status}`));
        }
        const paid = yield* send({ type: "pay", amount: 10 });
        const paidBody = paid.data as {
          readonly ok?: boolean;
          readonly balance?: number;
          readonly order?: { readonly status?: string };
        };
        if (paid.status !== 200 || paidBody.order?.status !== "Paid" || paidBody.balance !== 0) {
          return yield* Effect.fail(new Error(`expected Paid with balance 0, got ${JSON.stringify(paidBody)}`));
        }
        return {
          verified: true,
          healthStatus: health.status,
          orderId,
          finalStatus: paidBody.order.status,
          finalBalance: paidBody.balance,
        };
      }).pipe(
        Effect.ensuring(
          Effect.ignore(requestJson(`${base}/api/orders/${orderId}`, "DELETE", undefined, input.shopper)),
        ),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
);

const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const state = await resolveAlchemyStateLayer<State>({
  from: import.meta.url,
  defaultPrefix: "alchemy/vibestack-order/",
});

export default Alchemy.Stack(
  "VibestackOrderExample",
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
    const worker = yield* OrderWorker(senderTokens).pipe(Alchemy.AdoptPolicy.adopt(true));
    if (ctx.dev) {
      return {
        url: worker.url.as<string>(),
        workerName: worker.workerName,
        verified: false,
        senderTokens,
      };
    }
    const verification = yield* VerifyOrderDeploy({
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      shopper: senderTokens.Shopper,
    });
    return {
      url: worker.url.as<string>(),
      workerName: worker.workerName,
      verified: verification.verified,
      senderTokens,
    };
  }),
);
