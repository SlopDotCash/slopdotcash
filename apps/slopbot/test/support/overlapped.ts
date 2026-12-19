import type { Handler } from "@repo/platform/testing/internet"

export interface Overlap {
  readonly handler: Handler
  readonly finished: number[]
  readonly paths: string[]
  peak: number
  together: number
}

const pullPath = /\/(?:pulls|issues)\/(\d+)(?:\/|$)/u

export function overlapped(inner: Handler, turns: (pull: number) => number): Overlap {
  const active = new Map<number, number>()
  let requests = 0
  const seen: Overlap = {
    finished: [],
    paths: [],
    peak: 0,
    together: 0,
    handler: async (request) => {
      const url = new URL(request.url)
      const pull = Number(pullPath.exec(url.pathname)?.[1] ?? 0)
      seen.paths.push(`${url.pathname}${url.search}`)
      requests += 1
      if (pull > 0) active.set(pull, (active.get(pull) ?? 0) + 1)
      seen.peak = Math.max(seen.peak, requests)
      seen.together = Math.max(seen.together, active.size)
      try {
        for (let turn = 0; turn < turns(pull); turn += 1) await Promise.resolve()
        const answer = await inner(request)
        if (pull > 0 && !seen.finished.includes(pull) && url.pathname.endsWith(`/pulls/${pull}`) && seen.paths.filter((path) => path.endsWith(`/pulls/${pull}`)).length > 1) seen.finished.push(pull)
        return answer
      } finally {
        requests -= 1
        const left = (active.get(pull) ?? 1) - 1
        if (left > 0) active.set(pull, left)
        else active.delete(pull)
      }
    },
  }
  return seen
}
