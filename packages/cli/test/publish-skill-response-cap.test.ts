import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

function committedSkillScratch(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-response-cap-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill registry response cap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN;
  });

  test("stops an endless registry answer at 1 MiB, keeping status and the snippet path", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      let chunksPulled = 0;
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        type: "bytes",
        pull(controller) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array(64 * 1024).fill(97));
        },
        cancel() {
          cancelled = true;
        },
      });
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 201 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      expect(cancelled).toBe(true);
      expect(chunksPulled).toBeLessThanOrEqual(20);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.httpStatus).toBe(201);
      expect(typeof parsed.data.receipts[0]?.response).toBe("string");
      expect((parsed.data.receipts[0]?.response as string).length).toBe(500);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("stops a one-byte-at-a-time registry answer at 1 MiB without retaining whole views", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      let chunksPulled = 0;
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        type: "bytes",
        pull(controller) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array([97]));
        },
        cancel() {
          cancelled = true;
        },
      });
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 201 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      expect(cancelled).toBe(true);
      expect(chunksPulled).toBeLessThanOrEqual(1024 * 1024 + 20);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect((parsed.data.receipts[0]?.response as string).length).toBe(500);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a small registry answer still parses as JSON unchanged", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      vi.stubGlobal(
        "fetch",
        vi.fn(() =>
          Promise.resolve(
            new Response(JSON.stringify({ ok: true, id: "skill-1" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          ),
        ),
      );
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.response).toEqual({ ok: true, id: "skill-1" });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("an oversized receipt with a complete JSON prefix uses the text snippet", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      const atLimit = '{"ok":true}'.padEnd(1024 * 1024);
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(atLimit + "!", { status: 201 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.httpStatus).toBe(201);
      expect(parsed.data.receipts[0]?.response).toBe(atLimit.slice(0, 500));
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a single chunk far past the cap is stopped at 1 MiB with the reader cancelled", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        type: "bytes",
        start(controller) {
          controller.enqueue(new Uint8Array(8 * 1024 * 1024).fill(97));
        },
        cancel() {
          cancelled = true;
        },
      });
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 201 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      expect(cancelled).toBe(true);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.httpStatus).toBe(201);
      expect(typeof parsed.data.receipts[0]?.response).toBe("string");
      expect((parsed.data.receipts[0]?.response as string).length).toBe(500);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a non-byte body past the cap is truncated under the default reader, not buffered whole", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      let chunksPulled = 0;
      let cancelled = false;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array(8 * 1024 * 1024).fill(97));
        },
        cancel() {
          cancelled = true;
        },
      });
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 201 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      expect(cancelled).toBe(true);
      expect(chunksPulled).toBeLessThanOrEqual(2);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.httpStatus).toBe(201);
      expect(typeof parsed.data.receipts[0]?.response).toBe("string");
      expect((parsed.data.receipts[0]?.response as string).length).toBe(500);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a small non-byte registry answer still parses as JSON via the default reader", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ ok: true, id: "skill-2" })));
          controller.close();
        },
      });
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 200 }))));
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.response).toEqual({ ok: true, id: "skill-2" });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("endless empty reads are bounded instead of spinning to the fetch abort", async () => {
    const scratch = committedSkillScratch();
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN = "test-token";
      let reads = 0;
      let cancelled = false;
      const body = {
        getReader: () => ({
          read: () => {
            reads += 1;
            return Promise.resolve({ done: false, value: new Uint8Array(0) });
          },
          cancel: () => {
            cancelled = true;
            return Promise.resolve();
          },
          releaseLock: () => undefined,
        }),
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve({ ok: true, status: 201, body } as unknown as Response)),
      );
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://registry.example.test/v1/skills",
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_CAP_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).toBe(0);
      expect(cancelled).toBe(true);
      expect(reads).toBeLessThanOrEqual(1025);
      const parsed = JSON.parse(recorder.out()) as {
        data: { receipts: readonly { published: boolean; httpStatus: number; response: unknown }[] };
      };
      expect(parsed.data.receipts[0]?.published).toBe(true);
      expect(parsed.data.receipts[0]?.response).toBe("");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
