// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { assert, it } from "@effect/vitest"
import { Cause } from "effect"
import { failureLine } from "../src/programExit.ts"

it('A failure line stays one line when its tag or message carries line breaks or terminal controls (spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end")', () => {
  assert.deepStrictEqual(
    {
      message: failureLine(Cause.fail({ _tag: "FeedRefused", feed: "prices\nforged: ok", reason: "down\r\nretry\u001b[31m" })),
      tag: failureLine(Cause.fail({ _tag: "Bad\nTag", message: "plain" })),
      blank: failureLine(Cause.fail({ _tag: "\n", message: "\r\n" })),
      plain: failureLine(Cause.fail({ _tag: "CollectUsage", message: "Usage: collect <registry.json>" })),
    },
    {
      message: "FeedRefused: feed=prices forged: ok, reason=down  retry [31m",
      tag: "Bad Tag: plain",
      blank: "Defect",
      plain: "CollectUsage: Usage: collect <registry.json>",
    },
  )
})
