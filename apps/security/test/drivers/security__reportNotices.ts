// spec/security/reportNotices.md, "Story: Receive the report with its Inbox receipt and route it to the owners"; spec/security/reportNotices.md, "Story: Keep the report text private"; spec/security/reportNotices.md, "Story: Exclusions inform advice without deciding"; spec/security/reportNotices.md, "Story: Forward to GitHub and bind one verified receipt"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__reportNotices.conformance.ts";
import type { BodyDigest, Event, ReportNotices, SecretReportBody } from "../../gen/security__reportNotices.ts";
import { bindReportBodyDigest, reportNoticesReceive, reportNoticesRun, reportNoticesSend } from "../../src/operator/reminders.vibe";

function testBodyDigest(body: SecretReportBody): BodyDigest {
  return { object: 1, version: (body as unknown as string) === "revision" ? "revised" : "new" };
}

bindReportBodyDigest(testBodyDigest);

type Run = Effect.Success<ReturnType<typeof reportNoticesRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(reportNoticesRun(testBodyDigest));
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<ReportNotices, unknown>): Promise<"accepted" | "refused"> {
  return Effect.runPromise(
    sent.pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), NotAnEvent: () => Effect.succeed("refused" as const) }),
    ),
  );
}

export const driver: Driver = {
  reset: () => {
    runs.clear();
  },
  dispatch: async (key, event: Event, by) => outcome(reportNoticesSend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(reportNoticesReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["reportNotices"], walks: 20, steps: 20 };
