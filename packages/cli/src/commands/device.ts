import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";
import { scheduler } from "node:timers/promises";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const DEFAULT_APP = "apps/app";
const DEFAULT_PORT = 5173;
const APP_DIR_PATH = "__vibestack/app-dir";
const EXPOSURE = "Anyone on this network can open this server and read the project's files through it while it runs.";
const VIRTUAL_INTERFACE = /^(utun|tun|tap|ppp|docker|br-|bridge|virbr|veth|vmnet|vboxnet|tailscale|zt|wg|awdl|llw|anpi|ap\d)/i;
const WIFI_INTERFACE = "en0";
const TCP_PROBE_MS = 250;
const HTTP_PROBE_MS = 2000;
const START_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_CHARS = 16_384;
const VALID_HOST = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*|\[[0-9A-Fa-f:.]+\]|[0-9A-Fa-f:]*:[0-9A-Fa-f:.]*)$/u;
const VALID_IOS_TARGET = /^(?:booted|[0-9A-Fa-f-]{36})$/u;
const VALID_ANDROID_TARGET = /^[A-Za-z0-9._:-]+$/u;

export interface DeviceFlags {
  readonly app: string | undefined;
  readonly host: string | undefined;
  readonly port: string | undefined;
  readonly https: boolean;
  readonly ios: boolean;
  readonly android: boolean;
  readonly target: string | undefined;
  readonly "dry-run": boolean;
}

export interface DeviceSummary {
  readonly app: string;
  readonly protocol: "http" | "https";
  readonly host: string;
  readonly port: number;
  readonly localUrl: string;
  readonly networkUrls: readonly string[];
  readonly reused: boolean;
  readonly exposureWarning?: string;
  readonly openedOn?: "ios" | "android";
  readonly target?: string;
  readonly adbReversed?: readonly string[];
  readonly commands: readonly string[];
}

export interface DeviceOps {
  readonly platform: NodeJS.Platform;
  readonly lanAddresses: () => readonly string[];
  readonly probeAppDir: (baseUrl: string) => Promise<string | undefined>;
  readonly listAndroidDevices: () => readonly string[];
  readonly adbReverse: (serial: string, port: number) => { readonly ok: boolean; readonly error?: string };
  readonly openAndroidUrl: (serial: string, url: string) => { readonly ok: boolean; readonly error?: string };
  readonly openIosUrl: (target: string, url: string) => { readonly ok: boolean; readonly error?: string };
  readonly startServer: (options: {
    readonly rootDir: string;
    readonly appDir: string;
    readonly host: string;
    readonly port: number;
    readonly https: boolean;
  }) => Promise<{ readonly ok: boolean; readonly port: number; readonly error?: string; readonly stop?: () => void }>;
}

export function lanAddresses(): readonly string[] {
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, entries]) =>
      (entries ?? []).map((entry) => ({
        ...entry,
        wifi: name === WIFI_INTERFACE,
        virtual: VIRTUAL_INTERFACE.test(name) || entry.address.startsWith("169.254."),
      })),
    )
    .filter((entry) => entry.family === "IPv4" && !entry.internal)
    .sort((a, b) => Number(a.virtual) - Number(b.virtual) || Number(b.wifi) - Number(a.wifi))
    .map((entry) => entry.address);
}

function acceptsTcp(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: TCP_PROBE_MS });
    const settle = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => settle(true));
    socket.once("error", () => settle(false));
    socket.once("timeout", () => settle(false));
  });
}

function unbracketHost(host: string): string {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}

function urlHost(host: string): string {
  const bare = unbracketHost(host);
  return bare.includes(":") ? `[${bare}]` : bare;
}

function canonicalIpv6Bracketed(bare: string): string | undefined {
  if (!net.isIPv6(bare)) return undefined;
  try {
    return new URL(`http://[${bare}]/`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isWildcardHost(host: string): boolean {
  const bare = unbracketHost(host);
  return bare === "0.0.0.0" || canonicalIpv6Bracketed(bare) === "[::]";
}

function isLoopbackHost(host: string): boolean {
  const bare = unbracketHost(host).toLowerCase();
  if (bare === "localhost" || bare === "localhost.") return true;
  if (net.isIPv4(bare)) return bare.startsWith("127.");
  const ipv6 = canonicalIpv6Bracketed(bare);
  return ipv6 === "[::1]" || (ipv6 !== undefined && ipv6.startsWith("[::ffff:7f"));
}

async function probeAppDir(baseUrl: string): Promise<string | undefined> {
  const parsed = new URL(baseUrl);
  const host = unbracketHost(parsed.hostname);
  const port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80));
  if (!(await acceptsTcp(host, port))) return undefined;
  const target = new URL(APP_DIR_PATH, baseUrl);
  return new Promise((resolve) => {
    const onResponse = (response: http.IncomingMessage) => {
      if (response.statusCode === 200) {
        void text(response).then(
          (body) => resolve(body.trim() || undefined),
          () => resolve(undefined),
        );
      } else {
        response.resume();
        resolve(undefined);
      }
    };
    const req =
      target.protocol === "https:"
        ? https.get(target, { agent: false, timeout: HTTP_PROBE_MS, rejectUnauthorized: false }, onResponse)
        : http.get(target, { agent: false, timeout: HTTP_PROBE_MS }, onResponse);
    req.once("timeout", () => {
      req.destroy();
      resolve(undefined);
    });
    req.once("error", () => resolve(undefined));
  });
}

function parseAdbDevices(stdout: string): readonly string[] {
  return stdout
    .split(/\r?\n/u)
    .slice(1)
    .flatMap((line) => {
      const [serial, state] = line.trim().split(/\s+/u);
      return state === "device" && serial !== undefined && serial.length > 0 ? [serial] : [];
    });
}

function runCommandSync(binary: string, args: readonly string[]): { readonly ok: boolean; readonly stdout: string; readonly error?: string } {
  const result = spawnSync(binary, [...args], { encoding: "utf8" });
  if (result.error) return { ok: false, stdout: "", error: result.error.message };
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `${binary} exited with code ${String(result.status ?? 1)}`).trim();
    return { ok: false, stdout: result.stdout ?? "", error: detail };
  }
  return { ok: true, stdout: result.stdout ?? "" };
}

function defaultListAndroidDevices(): readonly string[] {
  const result = runCommandSync("adb", ["devices"]);
  return result.ok ? parseAdbDevices(result.stdout) : [];
}

function defaultAdbReverse(serial: string, port: number): { readonly ok: boolean; readonly error?: string } {
  const result = runCommandSync("adb", ["-s", serial, "reverse", `tcp:${String(port)}`, `tcp:${String(port)}`]);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function defaultOpenAndroidUrl(serial: string, url: string): { readonly ok: boolean; readonly error?: string } {
  const result = runCommandSync("adb", ["-s", serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url]);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function defaultOpenIosUrl(target: string, url: string): { readonly ok: boolean; readonly error?: string } {
  const result = runCommandSync("xcrun", ["simctl", "openurl", target, url]);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function findViteBin(rootDir: string): string | undefined {
  const bin = process.platform === "win32" ? "vite.cmd" : "vite";
  const candidate = path.join(rootDir, "node_modules", ".bin", bin);
  return fs.existsSync(candidate) ? candidate : undefined;
}

function stripAnsi(input: string): string {
  let result = "";
  for (let i = 0; i < input.length; i += 1) {
    if (input.charCodeAt(i) === 27 && input[i + 1] === "[") {
      i += 2;
      while (i < input.length) {
        const code = input.charCodeAt(i);
        if (code >= 0x40 && code <= 0x7e) break;
        i += 1;
      }
      continue;
    }
    result += input[i] ?? "";
  }
  return result;
}

function defaultStartServer(options: {
  readonly rootDir: string;
  readonly appDir: string;
  readonly host: string;
  readonly port: number;
  readonly https: boolean;
}): Promise<{ readonly ok: boolean; readonly port: number; readonly error?: string; readonly stop?: () => void }> {
  const viteBin = findViteBin(options.rootDir);
  if (!viteBin) {
    return Promise.resolve({ ok: false, port: options.port, error: "vite binary not found in node_modules/.bin. Run pnpm install." });
  }
  const args = ["--host", options.host, "--port", String(options.port), "--strictPort"];
  return new Promise((resolve) => {
    const child = spawn(viteBin, args, {
      cwd: options.appDir,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...(options.https ? { VIBESTACK_DEVICE_HTTPS: "1" } : {}) },
    });
    const timeoutController = new AbortController();
    let settled = false;
    let output = "";

    const stopChild = () => {
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGTERM");
          return;
        } catch (_groupError) {
          try {
            child.kill("SIGTERM");
          } catch (_fallbackError) {
            return;
          }
          return;
        }
      }
      try {
        child.kill("SIGTERM");
      } catch (_directError) {
        return;
      }
    };

    const cleanupListeners = () => {
      timeoutController.abort();
      child.stdout?.off("data", onChunk);
      child.stderr?.off("data", onChunk);
      child.off("error", onError);
      child.off("exit", onExit);
      child.stdout?.destroy();
      child.stderr?.destroy();
    };

    const finish = (outcome: { readonly ok: boolean; readonly port: number; readonly error?: string; readonly stop?: () => void }) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (outcome.ok) {
        child.unref();
      }
      resolve(outcome);
    };

    const onChunk = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-MAX_OUTPUT_CHARS);
      const clean = stripAnsi(output);
      const match = /https?:\/\/[^\s/]+:(\d+)/u.exec(clean);
      if (match?.[1] !== undefined) {
        finish({ ok: true, port: Number(match[1]), stop: stopChild });
      }
    };

    const onError = (error: Error) => {
      finish({ ok: false, port: options.port, error: error.message });
    };

    const onExit = (code: number | null) => {
      finish({ ok: false, port: options.port, error: stripAnsi(output).trim() || `vite exited with code ${String(code ?? 1)}` });
    };

    child.stdout?.on("data", onChunk);
    child.stderr?.on("data", onChunk);
    child.once("error", onError);
    child.once("exit", onExit);

    void scheduler.wait(START_TIMEOUT_MS, { signal: timeoutController.signal }).then(
      () => {
        if (!settled) {
          stopChild();
          finish({ ok: false, port: options.port, error: `Timed out waiting for vite dev server on port ${String(options.port)}.` });
        }
      },
      () => undefined,
    );
  });
}

export const defaultDeviceOps: DeviceOps = {
  platform: process.platform,
  lanAddresses,
  probeAppDir,
  listAndroidDevices: defaultListAndroidDevices,
  adbReverse: defaultAdbReverse,
  openAndroidUrl: defaultOpenAndroidUrl,
  openIosUrl: defaultOpenIosUrl,
  startServer: defaultStartServer,
};

function parsePort(raw: string | undefined): number | undefined {
  if (raw === undefined) return DEFAULT_PORT;
  if (!/^\d+$/u.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : undefined;
}

function validateHost(raw: string): string | undefined {
  const bare = unbracketHost(raw);
  const bracketMismatch = raw.startsWith("[") !== raw.endsWith("]");
  const invalidIpv6 = (raw.startsWith("[") || raw.endsWith("]") || raw.includes(":")) && (bracketMismatch || !net.isIPv6(bare));
  if (raw.length === 0 || raw.startsWith("-") || raw.length > 253 || !VALID_HOST.test(raw) || invalidIpv6) {
    return `Invalid host "${raw}". Provide a valid hostname or IP address without a leading "-".`;
  }
  return undefined;
}

function validateTarget(raw: string, flags: DeviceFlags): string | undefined {
  if (raw.length === 0 || raw.startsWith("-")) {
    return `Invalid target "${raw}". Target must not be empty or start with "-".`;
  }
  if (flags.ios && !VALID_IOS_TARGET.test(raw)) {
    return `Invalid iOS Simulator target "${raw}". Expected "booted" or a simulator UDID.`;
  }
  if (flags.android && !VALID_ANDROID_TARGET.test(raw)) {
    return `Invalid Android target "${raw}".`;
  }
  return undefined;
}

function resolveAppDir(rootDir: string, requested: string | undefined): { readonly ok: true; readonly rel: string; readonly abs: string } | { readonly ok: false; readonly message: string; readonly exitCode: 1 | 2 } {
  if (requested !== undefined && requested.trim() === "") {
    return { ok: false, message: "--app must not be empty.", exitCode: 2 };
  }
  const rel = requested ?? DEFAULT_APP;
  const abs = path.resolve(rootDir, rel);
  if (!fs.existsSync(abs)) {
    return { ok: false, message: `App path "${rel}" does not exist.`, exitCode: 1 };
  }
  const realRoot = fs.realpathSync(rootDir);
  const realAbs = fs.realpathSync(abs);
  const relative = path.relative(realRoot, realAbs);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return { ok: false, message: `App path "${rel}" must stay inside the workspace root.`, exitCode: 1 };
  }
  if (!fs.existsSync(path.join(realAbs, "package.json"))) {
    return { ok: false, message: `No package.json found at "${rel}".`, exitCode: 1 };
  }
  return { ok: true, rel: relative.split(path.sep).join("/") || ".", abs: realAbs };
}

function buildCommands(appRel: string, port: number, platform: NodeJS.Platform): readonly string[] {
  const appFlag = appRel === DEFAULT_APP ? "" : ` --app ${appRel}`;
  return [
    ...(platform === "darwin" ? [`pnpm cli device --ios${appFlag} --port ${String(port)}`] : []),
    `pnpm cli device --android${appFlag} --port ${String(port)}`,
  ];
}

function formatLines(summary: DeviceSummary): readonly string[] {
  const lines = [
    `app: ${summary.app} (${summary.reused ? "reused" : "served"})`,
    `local: ${summary.localUrl}`,
    ...summary.networkUrls.map((url) => `network: ${url}`),
  ];
  if (summary.exposureWarning) lines.push(`warning: ${summary.exposureWarning}`);
  if (summary.adbReversed && summary.adbReversed.length > 0) {
    lines.push(`adb reverse: ${summary.adbReversed.join(", ")}`);
  }
  if (summary.openedOn) {
    lines.push(`opened: ${summary.openedOn}${summary.target ? ` (${summary.target})` : ""}`);
  }
  for (const command of summary.commands) {
    lines.push(`reuse: ${command}`);
  }
  return lines;
}

export async function runDeviceWith(
  { flags, positionals }: { readonly flags: DeviceFlags; readonly positionals?: readonly string[] },
  ctx: CliContext,
  ops: DeviceOps = defaultDeviceOps,
): Promise<CommandResult> {
  if (positionals !== undefined && positionals.length > 0) {
    return { ok: false, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --app <dir> instead.`, exitCode: 2 };
  }
  if (flags.https && (flags.ios || flags.android)) {
    return { ok: false, message: "--https cannot be combined with --ios or --android.", exitCode: 2 };
  }
  if (flags.ios && flags.android) {
    return { ok: false, message: "Cannot combine --ios and --android in one invocation.", exitCode: 2 };
  }
  if (flags.ios && ops.platform !== "darwin") {
    return { ok: false, message: "--ios requires macOS with the iOS Simulator installed.", exitCode: 1 };
  }
  const port = parsePort(flags.port);
  if (port === undefined) {
    return { ok: false, message: `Invalid port "${flags.port ?? ""}". Provide an integer from 1 to 65535.`, exitCode: 2 };
  }
  if (flags.host !== undefined) {
    const hostError = validateHost(flags.host);
    if (hostError !== undefined) {
      return { ok: false, message: hostError, exitCode: 2 };
    }
  }
  if (flags.target !== undefined) {
    const targetError = validateTarget(flags.target, flags);
    if (targetError !== undefined) {
      return { ok: false, message: targetError, exitCode: 2 };
    }
  }
  const app = resolveAppDir(ctx.rootDir, flags.app);
  if (!app.ok) {
    return { ok: false, message: app.message, exitCode: app.exitCode };
  }

  const protocol: "http" | "https" = flags.https ? "https" : "http";
  const addresses = ops.lanAddresses();
  const requestedHost = flags.host ?? (flags.ios || flags.android || addresses.length === 0 ? "127.0.0.1" : "0.0.0.0");
  const bindHost = unbracketHost(requestedHost);
  const isLoopback = isLoopbackHost(bindHost);
  const isWildcard = isWildcardHost(bindHost);
  const localHost = isWildcard ? (bindHost.includes(":") ? "[::1]" : "127.0.0.1") : urlHost(bindHost);
  const probeUrl = `${protocol}://${localHost}:${String(port)}/`;
  const existingDir = await ops.probeAppDir(probeUrl);
  const reused = existingDir !== undefined && path.resolve(existingDir) === app.abs;

  if (reused) {
    const advertised = isWildcard ? addresses.map((addr) => `${protocol}://${addr}:${String(port)}/`) : [];
    for (const url of advertised) {
      const dir = await ops.probeAppDir(url);
      if (dir === undefined || path.resolve(dir) !== app.abs) {
        return {
          ok: false,
          message: `A device server for this app is already running on port ${String(port)}, but it is not reachable at ${url}, so it was started with a different --host than "${bindHost}". Stop it and re-run, or re-run with the host it was started with.`,
          exitCode: 1,
        };
      }
    }
    if (isLoopback) {
      for (const addr of addresses) {
        const url = `${protocol}://${addr}:${String(port)}/`;
        const dir = await ops.probeAppDir(url);
        if (dir !== undefined && path.resolve(dir) === app.abs) {
          return {
            ok: false,
            message: `A device server for this app is already running on port ${String(port)} and is reachable at ${url}, so it is exposed to this network even though "${bindHost}" was requested. Stop it and re-run for a loopback-only server, or re-run without a loopback --host to reuse it.`,
            exitCode: 1,
          };
        }
      }
    }
  }

  let activePort = port;
  let startedStop: (() => void) | undefined;
  if (!reused && !flags["dry-run"]) {
    const started = await ops.startServer({
      rootDir: ctx.rootDir,
      appDir: app.abs,
      host: bindHost,
      port,
      https: flags.https,
    });
    if (!started.ok) {
      return { ok: false, message: started.error ?? "Failed to start device server.", exitCode: 1 };
    }
    activePort = started.port;
    startedStop = started.stop;
  }

  const fail = (message: string, exitCode: number, data?: unknown): CommandResult => {
    startedStop?.();
    return data === undefined ? { ok: false, message, exitCode } : { ok: false, message, exitCode, data };
  };

  const localUrl = `${protocol}://${localHost}:${String(activePort)}/`;
  const networkUrls = isLoopback
    ? []
    : isWildcard
      ? addresses.map((addr) => `${protocol}://${addr}:${String(activePort)}/`)
      : [`${protocol}://${localHost}:${String(activePort)}/`];

  const adbReversed: string[] = [];
  let openedOn: "ios" | "android" | undefined;
  let chosenTarget = flags.target;

  if (flags.android) {
    const devices = ops.listAndroidDevices();
    if (devices.length === 0) {
      return fail("No Android device or emulator is attached. Start an emulator or connect a device with adb.", 1);
    }
    if (chosenTarget === undefined) {
      if (devices.length > 1) {
        return fail(
          `Multiple Android devices attached (${devices.join(", ")}). Re-run with --target <serial>.`,
          2,
          { devices },
        );
      }
      chosenTarget = devices[0];
    } else if (!devices.includes(chosenTarget)) {
      return fail(
        `Android target "${chosenTarget}" is not attached. Available: ${devices.join(", ")}.`,
        1,
        { devices },
      );
    }
    if (!flags["dry-run"] && chosenTarget !== undefined) {
      const reversed = ops.adbReverse(chosenTarget, activePort);
      if (!reversed.ok) {
        return fail(`adb reverse failed for ${chosenTarget}: ${reversed.error ?? "unknown error"}`, 1);
      }
      adbReversed.push(chosenTarget);
      const opened = ops.openAndroidUrl(chosenTarget, localUrl);
      if (!opened.ok) {
        return fail(`Failed to open Chrome on ${chosenTarget}: ${opened.error ?? "unknown error"}`, 1);
      }
      openedOn = "android";
    }
  } else if (flags.ios) {
    const target = chosenTarget ?? "booted";
    chosenTarget = target;
    if (!flags["dry-run"]) {
      const opened = ops.openIosUrl(target, localUrl);
      if (!opened.ok) {
        return fail(`Failed to open Safari on iOS Simulator (${target}): ${opened.error ?? "unknown error"}`, 1);
      }
      openedOn = "ios";
    }
  } else if (!flags["dry-run"]) {
    for (const serial of ops.listAndroidDevices()) {
      const reversed = ops.adbReverse(serial, activePort);
      if (reversed.ok) adbReversed.push(serial);
    }
  }

  const summary: DeviceSummary = {
    app: app.rel,
    protocol,
    host: bindHost,
    port: activePort,
    localUrl,
    networkUrls,
    reused,
    ...(networkUrls.length > 0 ? { exposureWarning: EXPOSURE } : {}),
    ...(openedOn ? { openedOn } : {}),
    ...(chosenTarget ? { target: chosenTarget } : {}),
    ...(adbReversed.length > 0 ? { adbReversed } : {}),
    commands: buildCommands(app.rel, activePort, ops.platform),
  };

  return { ok: true, data: summary, lines: formatLines(summary) };
}

export const deviceCommand = defineCommand({
  name: "device",
  summary: "Serve the app to a phone on the same Wi-Fi, iOS Simulator, or Android emulator",
  usage: "pnpm cli device [--app <dir>] [--host <host>] [--port <n>] [--https] [--ios] [--android] [--target <id>] [--dry-run] [--json]",
  flags: {
    app: {
      kind: "string",
      description: "Workspace app directory to serve (defaults to apps/app)",
    },
    host: {
      kind: "string",
      description: "Bind address (defaults to 0.0.0.0 on LAN, or 127.0.0.1 for simulator/emulator)",
    },
    port: {
      kind: "string",
      short: "p",
      description: "Server port to serve or reuse (defaults to 5173)",
    },
    https: {
      kind: "boolean",
      description: "Serve over HTTPS with a self-signed certificate (refused with --ios or --android)",
    },
    ios: {
      kind: "boolean",
      description: "Open the app in Safari in the iOS Simulator",
    },
    android: {
      kind: "boolean",
      description: "Run adb reverse and open the app in Chrome on an Android emulator/device",
    },
    target: {
      kind: "string",
      description: "Specific iOS Simulator UDID or Android adb serial",
    },
    "dry-run": {
      kind: "boolean",
      description: "Resolve addresses, reuse status, and target validation without starting Vite or launching devices",
    },
  },
  run: (args, ctx) => runDeviceWith(args, ctx),
});
