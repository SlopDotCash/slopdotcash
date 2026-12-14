import { Effect, Exit, Layer } from "effect";
import { expect, it } from "vitest";
import { D1, RowMismatch, d1, sql } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { SubmissionFeeRates, type SlopRateRow } from "@repo/ports/backend";
import { SubmissionFeeRatesLive, allRates, appendRate, newestRate } from "../src/submissionFee/rates.vibe";

const validA: SlopRateRow = {
  effectiveAt: "2026-11-17T12:00:00.000Z",
  slopPerUsd: "250",
  source: "official-pool:initial",
  createdAt: "2026-11-17T11:30:00.000Z",
};

const validB: SlopRateRow = {
  effectiveAt: "2026-11-18T12:00:00.000Z",
  slopPerUsd: "300.25",
  source: "official-pool:band",
  createdAt: "2026-11-18T11:30:00.000Z",
};

const epochRate: SlopRateRow = {
  effectiveAt: "1970-01-01T00:00:00.000Z",
  slopPerUsd: "0.5",
  source: "pool",
  createdAt: "1970-01-01T00:00:00.000Z",
};

async function withDb<A>(fn: (layer: Layer.Layer<D1 | SubmissionFeeRates>) => Promise<A>): Promise<A> {
  const memory = openMemoryD1(readMigrations());
  const base = d1(memory.database);
  const full = Layer.provideMerge(SubmissionFeeRatesLive, base);
  try {
    return await fn(full);
  } finally {
    memory.close();
  }
}

it('rejects malformed, non-canonical, and hostile rows in appendRate without writing to submission_fee_rates (spec/backend/submissionFeeTerms.md, "A SLOP rate is in force from its own hour, and the previous one still counts for 48 hours")', async () => {
  await withDb(async (layer) => {
    const inherited = Object.assign(Object.create(validA) as Record<string, unknown>, {});
    const throwingGetter: Record<string, unknown> = {
      slopPerUsd: validA.slopPerUsd,
      source: validA.source,
      createdAt: validA.createdAt,
    };
    Object.defineProperty(throwingGetter, "effectiveAt", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    const revocable = Proxy.revocable(validA, {});
    revocable.revoke();

    class CustomRate {
      effectiveAt = validA.effectiveAt;
      slopPerUsd = validA.slopPerUsd;
      source = validA.source;
      createdAt = validA.createdAt;
    }

    const badRows: ReadonlyArray<unknown> = [
      null,
      undefined,
      "250",
      [validA.effectiveAt, validA.slopPerUsd, validA.source, validA.createdAt],
      new CustomRate(),
      inherited,
      throwingGetter,
      revocable.proxy,
      { ...validA, effectiveAt: "2026-11-17T12:00:00Z" },
      { ...validA, effectiveAt: "2026-11-17T12:00:00.000+00:00" },
      { ...validA, effectiveAt: "2026-02-30T00:00:00.000Z" },
      { ...validA, effectiveAt: "1969-12-31T23:59:59.999Z" },
      { ...validA, effectiveAt: "+010000-01-01T00:00:00.000Z" },
      { ...validA, effectiveAt: "not-a-date" },
      { ...validA, slopPerUsd: "0" },
      { ...validA, slopPerUsd: "0.000" },
      { ...validA, slopPerUsd: "-250" },
      { ...validA, slopPerUsd: "00250" },
      { ...validA, slopPerUsd: "1e3" },
      { ...validA, slopPerUsd: " 250 " },
      { ...validA, slopPerUsd: "abc" },
      { ...validA, slopPerUsd: "1." },
      { ...validA, source: "" },
      { ...validA, source: "   " },
      { ...validA, source: " pool" },
      { ...validA, source: "pool\n" },
      { ...validA, source: "pool\u202e" },
      { ...validA, createdAt: "2026-11-17T12:00:00Z" },
      { ...validA, createdAt: "1969-12-31T23:59:59.999Z" },
      { ...validA, createdAt: "invalid" },
    ];

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* D1;
        const rates = yield* SubmissionFeeRates;
        const changes: number[] = [];
        for (const bad of badRows) {
          const directStmt = appendRate(bad as SlopRateRow);
          changes.push(yield* db.run(directStmt));
          const svcStmt = yield* rates.append(bad as SlopRateRow);
          changes.push(yield* db.run(svcStmt));
        }
        const stored = yield* db.all(sql`SELECT effective_at, slop_per_usd, source, created_at FROM submission_fee_rates`);
        return { changes, stored };
      }).pipe(Effect.provide(layer)),
    );

    expect(result.changes.every((c) => c === 0)).toBe(true);
    expect(result.stored).toEqual([]);
  });
});

it('fails with RowMismatch when allRates or newestRate reads malformed or non-canonical stored rows (spec/backend/submissionFeeTerms.md, "A SLOP rate is in force from its own hour, and the previous one still counts for 48 hours")', async () => {
  const corruptCases: ReadonlyArray<readonly [string, string]> = [
    ["2026-11-17T12:00:00Z", "250"],
    ["1969-12-31T23:59:59.999Z", "250"],
    ["+010000-01-01T00:00:00.000Z", "250"],
    ["not-a-date", "250"],
    ["2026-11-17T12:00:00.000Z", "0"],
    ["2026-11-17T12:00:00.000Z", "-5"],
    ["2026-11-17T12:00:00.000Z", "00250"],
    ["2026-11-17T12:00:00.000Z", "abc"],
  ];

  for (const [effectiveAt, slopPerUsd] of corruptCases) {
    await withDb(async (layer) => {
      const exits = await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* D1;
          yield* db.run(
            sql`INSERT INTO submission_fee_rates (effective_at, slop_per_usd, source, created_at) VALUES (${effectiveAt}, ${slopPerUsd}, 'corrupt', '2026-11-17T12:00:00.000Z')`,
          );
          const allExit = yield* Effect.exit(allRates());
          const newestExit = yield* Effect.exit(newestRate());
          return { allExit, newestExit };
        }).pipe(Effect.provide(layer)),
      );

      expect(Exit.isFailure(exits.allExit)).toBe(true);
      if (Exit.isFailure(exits.allExit)) {
        const err = exits.allExit.cause.reasons[0];
        expect(err?._tag).toBe("Fail");
        if (err?._tag === "Fail") {
          expect(err.error).toBeInstanceOf(RowMismatch);
        }
      }
      expect(Exit.isFailure(exits.newestExit)).toBe(true);
      if (Exit.isFailure(exits.newestExit)) {
        const err = exits.newestExit.cause.reasons[0];
        expect(err?._tag).toBe("Fail");
        if (err?._tag === "Fail") {
          expect(err.error).toBeInstanceOf(RowMismatch);
        }
      }
    });
  }
});

it('newestRate does not hide an extended-year or corrupt earlier-sorting row behind a lexicographically larger valid row (spec/backend/submissionFeeTerms.md, "A SLOP rate is in force from its own hour, and the previous one still counts for 48 hours")', async () => {
  await withDb(async (layer) => {
    const newestExit = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* D1;
        yield* db.run(appendRate(validB));
        yield* db.run(
          sql`INSERT INTO submission_fee_rates (effective_at, slop_per_usd, source, created_at) VALUES ('+010000-01-01T00:00:00.000Z', '500', 'corrupt', '2026-11-18T12:00:00.000Z')`,
        );
        return yield* Effect.exit(newestRate());
      }).pipe(Effect.provide(layer)),
    );

    expect(Exit.isFailure(newestExit)).toBe(true);
    if (Exit.isFailure(newestExit)) {
      const err = newestExit.cause.reasons[0];
      expect(err?._tag).toBe("Fail");
      if (err?._tag === "Fail") {
        expect(err.error).toBeInstanceOf(RowMismatch);
      }
    }
  });
});

it('preserves valid canonical rates including epoch boundary, null-prototype objects, decimals, and idempotent append (spec/backend/submissionFeeTerms.md, "A SLOP rate is in force from its own hour, and the previous one still counts for 48 hours")', async () => {
  await withDb(async (layer) => {
    const nullProtoValid = Object.assign(Object.create(null) as Record<string, unknown>, {
      effectiveAt: "2026-11-19T00:00:00.000Z",
      slopPerUsd: "310",
      source: "pool",
      createdAt: "2026-11-18T23:00:00.000Z",
    }) as unknown as SlopRateRow;

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* D1;
        const rates = yield* SubmissionFeeRates;
        const emptyNewest = yield* rates.newest();
        const emptyAll = yield* rates.all();
        const written = [
          yield* db.run(yield* rates.append(validB)),
          yield* db.run(yield* rates.append(epochRate)),
          yield* db.run(yield* rates.append(validA)),
          yield* db.run(yield* rates.append({ ...validA, slopPerUsd: "999" })),
          yield* db.run(yield* rates.append(nullProtoValid)),
        ];
        const stored = yield* rates.all();
        const newest = yield* rates.newest();
        return { emptyNewest, emptyAll, written, stored, newest };
      }).pipe(Effect.provide(layer)),
    );

    expect(result.emptyNewest).toBeNull();
    expect(result.emptyAll).toEqual([]);
    expect(result.written).toEqual([1, 1, 1, 0, 1]);
    expect(result.stored).toEqual([
      { effectiveAt: epochRate.effectiveAt, slopPerUsd: "0.5" },
      { effectiveAt: validA.effectiveAt, slopPerUsd: "250" },
      { effectiveAt: validB.effectiveAt, slopPerUsd: "300.25" },
      { effectiveAt: "2026-11-19T00:00:00.000Z", slopPerUsd: "310" },
    ]);
    expect(result.newest).toEqual({ effectiveAt: "2026-11-19T00:00:00.000Z", slopPerUsd: "310" });
  });
});
