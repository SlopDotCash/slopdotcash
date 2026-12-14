// spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Fetcher } from "@repo/platform/bindings"
import { type AccessActor, type AccessTarget, RepositoryAccessReader, repositoryAccessReader } from "../src/value/inbox/access.vibe"

const validTarget: AccessTarget = { path: "ada/alpha", repositoryId: 7001 }
const validActor: AccessActor = { githubId: "202", login: "bo" }

const validRepository = {
  id: 7001,
  node_id: "R_alpha01",
  full_name: "ada/alpha",
  private: false,
  owner: { id: 101, node_id: "U_ada", login: "ada", type: "User" as const },
}

function fetcherFrom(handler: (request: Request) => Promise<Response> | Response): Fetcher {
  return {
    fetch: (input: Request | URL | string, init?: RequestInit) => Promise.resolve(handler(input instanceof Request ? input : new Request(input, init))),
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

async function readWith(fetcher: unknown, target: unknown, actor: unknown) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const reader = yield* RepositoryAccessReader
      return yield* reader.read(target as AccessTarget, actor as AccessActor)
    }).pipe(Effect.provide(repositoryAccessReader(fetcher as Fetcher | undefined))),
  )
}

describe("slopbot inbox repository access reader bounds", () => {
  it(`spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable": non-plain, prototype-inherited, throwing-getter, or revoked-proxy targets and actors fail closed as undefined before calling fetcher`, async () => {
    let calls = 0
    const fetcher = fetcherFrom(() => {
      calls += 1
      return jsonResponse({ installation: "missing" })
    })

    const inheritedTarget: unknown = Object.create(validTarget)
    const inheritedActor: unknown = Object.create(validActor)
    const getterTarget = Object.defineProperty({ repositoryId: 7001 }, "path", {
      enumerable: true,
      get() {
        throw new Error("target getter exploded")
      },
    })
    const getterActor = Object.defineProperty({ githubId: "202" }, "login", {
      enumerable: true,
      get() {
        throw new Error("actor getter exploded")
      },
    })
    const revokedTarget = Proxy.revocable(validTarget, {})
    revokedTarget.revoke()
    const revokedActor = Proxy.revocable(validActor, {})
    revokedActor.revoke()
    class TargetCarrier {
      path = "ada/alpha"
      repositoryId = 7001
    }

    for (const candidate of [
      null,
      undefined,
      "ada/alpha",
      ["ada/alpha", 7001],
      new TargetCarrier(),
      inheritedTarget,
      getterTarget,
      revokedTarget.proxy,
    ]) {
      expect(await readWith(fetcher, candidate, validActor)).toBeUndefined()
    }

    for (const candidate of [
      null,
      undefined,
      "bo",
      ["202", "bo"],
      inheritedActor,
      getterActor,
      revokedActor.proxy,
    ]) {
      expect(await readWith(fetcher, validTarget, candidate)).toBeUndefined()
    }

    expect(calls).toBe(0)
  })

  it(`spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable": malformed repository paths, non-positive or non-integer repository IDs, and invalid actor IDs or logins return undefined without calling fetcher`, async () => {
    let calls = 0
    const fetcher = fetcherFrom(() => {
      calls += 1
      return jsonResponse({ installation: "missing" })
    })

    const badTargets: ReadonlyArray<unknown> = [
      { path: "", repositoryId: 7001 },
      { path: " ada/alpha ", repositoryId: 7001 },
      { path: "ada/\u200balpha", repositoryId: 7001 },
      { path: "ada/alpha\n", repositoryId: 7001 },
      { path: "no-slash", repositoryId: 7001 },
      { path: "ada/alpha/extra", repositoryId: 7001 },
      { path: "../alpha", repositoryId: 7001 },
      { path: "ada/..", repositoryId: 7001 },
      { path: "./alpha", repositoryId: 7001 },
      { path: "ada/.", repositoryId: 7001 },
      { path: `${"a".repeat(101)}/alpha`, repositoryId: 7001 },
      { path: "ada/alpha", repositoryId: 0 },
      { path: "ada/alpha", repositoryId: -7 },
      { path: "ada/alpha", repositoryId: 1.5 },
      { path: "ada/alpha", repositoryId: Number.NaN },
      { path: "ada/alpha", repositoryId: Number.POSITIVE_INFINITY },
      { path: "ada/alpha", repositoryId: Number.MAX_SAFE_INTEGER + 1 },
      { path: "ada/alpha", repositoryId: "7001" },
    ]
    for (const candidate of badTargets) {
      expect(await readWith(fetcher, candidate, validActor)).toBeUndefined()
    }

    const badActors: ReadonlyArray<unknown> = [
      { githubId: "", login: "bo" },
      { githubId: "0", login: "bo" },
      { githubId: "0202", login: "bo" },
      { githubId: " 202 ", login: "bo" },
      { githubId: "202\u200b", login: "bo" },
      { githubId: "1".repeat(21), login: "bo" },
      { githubId: 202, login: "bo" },
      { githubId: "202", login: "" },
      { githubId: "202", login: "-bo" },
      { githubId: "202", login: "bo " },
      { githubId: "202", login: "bo\u200b" },
      { githubId: "202", login: "bo\n" },
      { githubId: "202", login: "a".repeat(40) },
    ]
    for (const candidate of badActors) {
      expect(await readWith(fetcher, validTarget, candidate)).toBeUndefined()
    }

    expect(calls).toBe(0)
  })

  it(`spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable": valid queries forward canonical parameters while invalid bindings, fetcher defects, and malformed answers degrade to undefined`, async () => {
    const throwingFetcher = Object.defineProperty({}, "fetch", {
      enumerable: true,
      get() {
        throw new Error("fetcher getter exploded")
      },
    })
    const revokedFetcher = Proxy.revocable({}, {})
    revokedFetcher.revoke()
    for (const badFetcher of [undefined, null, "not-a-fetcher", {}, { fetch: "bad" }, throwingFetcher, revokedFetcher.proxy]) {
      expect(await readWith(badFetcher, validTarget, validActor)).toBeUndefined()
    }

    const seenUrls: Array<string> = []
    const responses: Array<() => Response> = [
      () => jsonResponse({ installation: "installed", installationId: 501, permission: "write", roleName: "maintain", repository: validRepository }),
      () => jsonResponse({ installation: "missing" }),
      () => jsonResponse({ installation: "suspended", installationId: 502 }),
      () => jsonResponse({ installation: "suspended", installationId: 0 }),
      () => jsonResponse({ installation: "suspended", installationId: 1.5 }),
      () => jsonResponse({ installation: "installed", installationId: 501, permission: "write", roleName: "maintain" }),
      () => jsonResponse({ installation: "installed", installationId: -1, permission: "write", roleName: "maintain", repository: validRepository }),
      () => jsonResponse({ installation: "installed", installationId: 501, permission: "write", roleName: "maintain", repository: { ...validRepository, id: 0 } }),
      () => jsonResponse({ installation: "installed", installationId: 501, permission: "write", roleName: "maintain", repository: { ...validRepository, full_name: "../evil" } }),
      () => jsonResponse({ error: "github_unavailable", message: "retry" }, 503),
      () => {
        throw new Error("synchronous fetcher defect")
      },
    ]
    const fetcher = fetcherFrom((request) => {
      seenUrls.push(request.url)
      const next = responses.shift()
      if (next === undefined) throw new Error("unexpected extra request")
      return next()
    })

    const nullProtoTarget: unknown = Object.assign(Object.create(null) as Record<string, unknown>, validTarget)
    const nullProtoActor: unknown = Object.assign(Object.create(null) as Record<string, unknown>, validActor)

    expect(await readWith(fetcher, nullProtoTarget, nullProtoActor)).toEqual({
      installation: "installed",
      installationId: 501,
      permission: "write",
      roleName: "maintain",
      repository: validRepository,
    })
    expect(seenUrls[0]).toBe(
      "https://slopbot.internal/v1/repository-access?repository=ada%2Falpha&repositoryId=7001&login=bo&githubId=202&includeRepository=1",
    )

    expect(await readWith(fetcher, validTarget, validActor)).toEqual({ installation: "missing" })
    expect(await readWith(fetcher, validTarget, validActor)).toEqual({ installation: "suspended", installationId: 502 })

    for (let i = 0; i < 8; i += 1) {
      expect(await readWith(fetcher, validTarget, validActor)).toBeUndefined()
    }
    expect(seenUrls).toHaveLength(11)
  })
})
