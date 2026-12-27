import { expect, test } from "bun:test";
import { runScenarios, type Evidence } from "./shared";

const evidence = () => ({ scenarios: {} }) as unknown as Evidence;

test("an empty scenario list is refused, not passed having run nothing", async () => {
  let persisted = 0;
  await expect(
    runScenarios(
      evidence(),
      async () => {
        persisted += 1;
      },
      [],
      async () => {},
    ),
  ).rejects.toThrow("at least one scenario per group");
  expect(persisted).toBe(0);
});

test("a group with no names is refused before any scenario runs", async () => {
  let ran = 0;
  let finalized = 0;
  const scenario = async () => {
    ran += 1;
  };
  await expect(
    runScenarios(
      evidence(),
      async () => {},
      [
        [["alpha"], scenario],
        [[], scenario],
      ],
      async () => {
        finalized += 1;
      },
    ),
  ).rejects.toThrow("at least one scenario per group");
  expect(ran).toBe(0);
  expect(finalized).toBe(0);
});

test("a named scenario still runs and passes", async () => {
  const run = evidence();
  const ran: string[] = [];
  await runScenarios(
    run,
    async () => {},
    [
      [
        ["alpha"],
        async () => {
          ran.push("alpha");
        },
      ],
    ],
    async () => {},
  );
  expect(ran).toEqual(["alpha"]);
  expect(run.scenarios?.alpha.status).toBe("passed");
});
