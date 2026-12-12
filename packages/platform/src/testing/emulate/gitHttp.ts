// spec/security/admission.md, "Acquisition binds one shallow fetch of the exact commit"
import { spawn } from "node:child_process";
import type { ServerResponse } from "node:http";
import {
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  asRecord,
  asString,
  createEmulatorServer,
  ownGet,
  sendBytes,
  sendJson,
  sendRedirect,
} from "vibestack/emulate";

export interface GitHttpState {
  root: string;
}

export interface GitHttpEmulator extends RunningEmulator<GitHttpState> {
  setRoot(root: string, namespace?: string): void;
  close(): Promise<void>;
}

function runGitHttpBackend(root: string, req: ParsedRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["http-backend"], {
      env: {
        PATH: process.env.PATH ?? "",
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        PATH_INFO: req.pathname,
        QUERY_STRING: req.url.search.slice(1),
        REQUEST_METHOD: req.method,
        CONTENT_TYPE: ownGet(req.headers, "content-type") ?? "",
        GIT_PROTOCOL: ownGet(req.headers, "git-protocol") ?? "",
        REMOTE_ADDR: "127.0.0.1",
      },
      stdio: ["pipe", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", () => resolve(Buffer.concat(chunks)));
    // git may answer and exit before reading a large request body; the
    // resulting EPIPE on stdin must not crash the emulator process.
    child.stdin.on("error", () => undefined);
    child.stdin.end(req.rawBytes);
  });
}

function sendCgiResponse(raw: Buffer, res: ServerResponse): void {
  const split = raw.indexOf("\r\n\r\n");
  if (split === -1) {
    sendJson(res, 500, { error: "invalid_git_cgi_response" });
    return;
  }
  let status = 200;
  let contentType = "application/octet-stream";
  const extra: Record<string, string> = {};
  for (const line of raw.subarray(0, split).toString("utf8").split("\r\n")) {
    const separator = line.indexOf(": ");
    if (separator <= 0) continue;
    const name = line.slice(0, separator);
    const value = line.slice(separator + 2);
    const lower = name.toLowerCase();
    if (lower === "status") {
      status = Number.parseInt(value, 10) || 200;
    } else if (lower === "content-type") {
      contentType = value;
    } else {
      extra[lower] = value;
    }
  }
  sendBytes(res, status, raw.subarray(split + 4), contentType, extra);
}

export async function createGitHttpEmulator(
  root: string,
  options?: EmulatorOptions,
): Promise<GitHttpEmulator> {
  let boundOrigin = "http://127.0.0.1:0";
  const server = await createEmulatorServer<GitHttpState>({
    options,
    createInitial: () => ({ root }),
    onControl: (req, res, ctx) => {
      if (req.pathname === "/__control/seed" && req.method === "POST") {
        const nextRoot = asString(asRecord(req.body)?.root);
        if (nextRoot) ctx.getState().root = nextRoot;
        ctx.save();
        sendJson(res, 200, { ok: true, root: ctx.getState().root });
        return true;
      }
      return false;
    },
    onRequest: async (req, res, ctx) => {
      if (req.pathname.startsWith("/moved/")) {
        sendRedirect(res, `${boundOrigin}${req.pathname.slice("/moved".length)}${req.url.search}`, undefined, 301);
        return;
      }
      const raw = await runGitHttpBackend(ctx.getState().root, req);
      sendCgiResponse(raw, res);
    },
  });
  boundOrigin = server.origin;
  return {
    ...server,
    setRoot: (nextRoot, namespace) => {
      server.getState(namespace).root = nextRoot;
    },
    close: () => server.stop(),
  };
}
