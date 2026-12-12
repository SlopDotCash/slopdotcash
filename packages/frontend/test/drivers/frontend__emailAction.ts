// spec/frontend/emailAction.md, "Story: Verify an email address after signing in from the link"; spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { Effect, Layer, ManagedRuntime, Stream } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import type { Driver, Options } from "../../gen/frontend__emailAction.conformance.ts";
import type { Event } from "../../gen/frontend__emailAction.ts";
import { SessionStore, storeOver } from "../../src/platform/storage.vibe";
import { type AccountEraser, BrowserSession } from "../../src/session/browserSession.vibe";
import { EmailLink, emailActionLayer, emailActionState } from "../../src/session/emailAction.vibe";
import { Session } from "../../src/session/session.vibe";

const validVerifyToken = "a".repeat(64);
const validUnsubscribeToken = `${"b".repeat(64)}.${"c".repeat(64)}`;

function makeMemoryStorage(map: Map<string, string>): Storage {
  return {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
}

function makeHarnessLayer(
  getActor: () => number,
  onEraser: (erase: AccountEraser) => void,
) {
  const storageMap = new Map<string, string>();
  const sessionLayer = Layer.succeed(Session, {
    changes: Stream.empty,
    view: () => Effect.succeed({ status: "signedOut" }),
    current: () =>
      Effect.sync(() => {
        const actor = getActor();
        return actor > 0 ? { githubId: String(actor), githubLogin: `user-${actor}`, admin: false } : null;
      }),
    refresh: () => Effect.succeed({ current: true, view: { status: "signedOut" } }),
    clear: () => Effect.void,
  });
  const browserLayer = Layer.succeed(BrowserSession, {
    observe: () => Effect.succeed({ status: "signedOut" }),
    signOut: () => Effect.void,
    sessionEnded: () => Effect.void,
    navigate: () => Effect.succeed(true),
    compose: () => Effect.succeed(true),
    saveReturn: () => Effect.succeed(true),
    returnPath: () => Effect.succeed("/"),
    lifetime: () => Effect.sync(() => ({ actorId: getActor(), epoch: 1 })),
    acceptPrivate: () => Effect.succeed(true),
    onAccountChange: (erase) => Effect.sync(() => onEraser(erase)),
  });
  const httpLayer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.makeWith<HttpClientError.HttpClientError, never, HttpClientError.HttpClientError, never>(
      (requestEffect) =>
        Effect.map(requestEffect, (request) => {
          const body = request.url.endsWith("/unsubscribe")
            ? { enabled: false, securityEnabled: false }
            : { enabled: true, securityEnabled: false, enrollmentAvailable: true, pending: null, availability: "verified" };
          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
          );
        }),
      (request) => Effect.succeed(request),
    ),
  );
  const deps = Layer.mergeAll(
    Layer.effect(SessionStore, storeOver("session", makeMemoryStorage(storageMap))),
    sessionLayer,
    browserLayer,
    httpLayer,
  );
  return Layer.provideMerge(emailActionLayer, deps);
}

type HarnessRuntime = ManagedRuntime.ManagedRuntime<Layer.Success<ReturnType<typeof makeHarnessLayer>>, unknown>;

class EmailActionHarness {
  private actor = 0;
  private erasers: AccountEraser[] = [];
  private runtime: HarnessRuntime | undefined;

  async reset(): Promise<void> {
    if (this.runtime !== undefined) {
      await this.runtime.dispose();
      this.runtime = undefined;
    }
    this.actor = 0;
    this.erasers = [];
    this.runtime = ManagedRuntime.make(
      makeHarnessLayer(
        () => this.actor,
        (erase) => {
          this.erasers.push(erase);
        },
      ),
    );
  }

  private get live(): HarnessRuntime {
    if (this.runtime === undefined) throw new Error("EmailActionHarness not initialized");
    return this.runtime;
  }

  observe() {
    return this.live.runPromise(emailActionState());
  }

  async dispatch(event: Event): Promise<"accepted" | "refused"> {
    switch (event.type) {
      case "capture": {
        if (event.kind === "NoEmailAction") return "refused";
        const hash =
          event.kind === "VerifyEmail"
            ? `#verify-email=${event.tokenValid ? validVerifyToken : "invalid"}`
            : `#unsubscribe-email=${event.tokenValid ? validUnsubscribeToken : "invalid"}`;
        const captured = await this.live.runPromise(Effect.flatMap(EmailLink, (link) => link.capture(hash)));
        return captured ? "accepted" : "refused";
      }
      case "checkSession": {
        const before = await this.observe();
        if (
          before.kind !== "VerifyEmail" ||
          !before.tokenValid ||
          before.done ||
          event.actorId < 0 ||
          event.requestGeneration !== before.generation
        ) {
          return "refused";
        }
        this.actor = event.actorId;
        await this.live.runPromise(Effect.flatMap(EmailLink, (link) => link.checkSession()));
        return "accepted";
      }
      case "accountChange": {
        this.actor = 0;
        for (const erase of [...this.erasers]) {
          await this.live.runPromise(erase(0));
        }
        return "accepted";
      }
      case "confirmAction": {
        const before = await this.observe();
        if (event.requestGeneration !== before.generation) return "refused";
        if (before.kind === "VerifyEmail") this.actor = before.signedIn;
        await this.live.runPromise(Effect.flatMap(EmailLink, (link) => link.confirm()));
        const after = await this.observe();
        return !before.done && after.done ? "accepted" : "refused";
      }
      case "dismiss": {
        await this.live.runPromise(Effect.flatMap(EmailLink, (link) => link.dismiss()));
        return "accepted";
      }
    }
  }
}

const harness = new EmailActionHarness();
await harness.reset();

export const driver: Driver = {
  reset: () => harness.reset(),
  dispatch: (_key, event) => harness.dispatch(event),
  observe: () => harness.observe(),
};

export const options: Options = { keys: ["emailAction"] };
