import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { cp } from "node:fs/promises";
import type http from "node:http";
import net from "node:net";
import os from "node:os";
import { join } from "node:path";
import { workerBuild } from "@repo/platform/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import vibelang from "vibelang-vite";
import { defineConfig, type Plugin } from "vite";

const workers = workerBuild({ workers: { _worker: "src/worker/pages.vibe", notify: "src/worker/notify.vibe" }, emptyOutDir: false });
const reactMode = JSON.stringify((process.env.NODE_ENV ?? "production") === "production" ? "production" : "development");
const environments = Object.fromEntries(
  Object.entries(workers.environments ?? {}).map(([name, options]) => [name, { ...options, define: { "process.env.NODE_ENV": reactMode } }]),
);
const contributorSite = join(import.meta.dirname, ".cache/contributor-site");

function namesAnAddress(host: string | undefined): boolean {
  const parsed = URL.parse(`http://${host ?? ""}`)?.hostname.replace(/^\[(.*)\]$/u, "$1") ?? "";
  // One trailing dot still names the same host, and every name under
  // .localhost is loopback (RFC 6761), so neither can be a rebinding domain.
  const name = parsed.replace(/\.$/u, "");
  return name === "localhost" || /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.localhost$/u.test(name) || net.isIP(name) !== 0;
}

function fromThisComputer(address: string | undefined): boolean {
  const own = (address ?? "").replace(/^::ffff:/u, "");
  return own === "::1" || own.startsWith("127.") || Object.values(os.networkInterfaces()).some((entries) => (entries ?? []).some((entry) => entry.address === own));
}

function askedByABrowser(req: http.IncomingMessage): boolean {
  const site = req.headers["sec-fetch-site"];
  return req.headers.origin !== undefined || (site !== undefined && site !== "none");
}

function appDirPlugin(): Plugin {
  return {
    name: "vibestack:app-dir",
    apply: "serve",
    configureServer(server) {
      const root = realpathSync(server.config.root);
      const paths = new Set(["/__vibestack/app-dir", `${server.config.base}__vibestack/app-dir`]);
      server.middlewares.use((req, res, next) => {
        if (!paths.has(req.url ?? "")) return next();
        if (!namesAnAddress(req.headers.host) || askedByABrowser(req) || !fromThisComputer(req.socket.remoteAddress)) return next();
        res.setHeader("content-type", "text/plain; charset=utf-8");
        res.end(root);
      });
    },
  };
}

function deviceHttpsOptions(): { readonly key: Buffer; readonly cert: Buffer } | undefined {
  if (process.env.VIBESTACK_DEVICE_HTTPS !== "1") return undefined;
  const dir = join(import.meta.dirname, ".cache/device-tls");
  const keyPath = join(dir, "key.pem");
  const certPath = join(dir, "cert.pem");
  if (!existsSync(keyPath) || !existsSync(certPath)) {
    mkdirSync(dir, { recursive: true });
    execFileSync("openssl", [
      "req",
      "-x509",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-days",
      "7",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ], { stdio: "ignore" });
  }
  return { key: readFileSync(keyPath), cert: readFileSync(certPath) };
}

const https = deviceHttpsOptions();

export default defineConfig({
  plugins: [appDirPlugin(), vibelang(), react(), tailwindcss()],
  server: { ...(https === undefined ? {} : { https }), warmup: { clientFiles: ["./index.html", "./src/main.tsx"] } },
  build: { assetsInlineLimit: (file) => (/\.(?:woff2?|ttf|otf)$/u.test(file) ? false : undefined) },
  environments,
  builder: {
    buildApp: async (builder) => {
      if (!existsSync(contributorSite)) throw new Error(`${contributorSite} is missing: pnpm build writes it with the contributor site program before vite build.`);
      const client = builder.environments.client;
      if (client !== undefined) await builder.build(client);
      await cp(contributorSite, join(import.meta.dirname, "dist"), { recursive: true });
      for (const name of Object.keys(environments)) {
        const target = builder.environments[name];
        if (target !== undefined) await builder.build(target);
      }
    },
  },
});
