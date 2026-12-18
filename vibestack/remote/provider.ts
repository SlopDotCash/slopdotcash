// Where a worktree's box comes from. A provider answers one question: which
// reachable machine serves this worktree. Everything after the SSH endpoint
// (bootstrap, repository, worktree, setup, limits) is box.ts and the same for all.
import { boatProvider } from "./boat.ts";
import { readState, writeState, type MachineConfig, type PoolBox, type ProviderConfig, type RepoMarker } from "./machine.ts";
import { sshControl, sshRun, type Box, type Provider } from "./ssh.ts";

interface Assignment { box: string }

function poolProvider(name: string, config: Extract<ProviderConfig, { kind: "ssh" }>): Provider {
  const targetOf = (box: PoolBox): Box => ({
    name: box.name,
    ssh: { host: box.host, port: box.port ?? null, user: box.user ?? null, identityFile: box.identityFile ?? null, hostKeyAlias: null, knownHostsFile: box.knownHostsFile ?? null },
  });
  const byName = (boxName: string) => {
    const box = config.boxes.find((candidate) => candidate.name === boxName);
    if (!box) throw new Error(`provider ${name} has no box named ${boxName}`);
    return targetOf(box);
  };
  const freeMemory = async (box: Box) => {
    const { code, stdout } = await sshRun(box.ssh, "awk '/MemAvailable/ {print $2}' /proc/meminfo", { timeoutMs: 15_000 });
    const text = stdout.toString().trim();
    return code === 0 && /^\d+$/u.test(text) ? Number(text) * 1024 : -1;
  };
  const reachable = async (boxes: Box[]) => {
    const free = await Promise.all(boxes.map(freeMemory));
    return boxes.flatMap((box, index) => ((free[index] ?? -1) >= 0 ? [{ box, free: free[index] ?? -1 }] : []));
  };
  const bestOf = async (boxes: Box[]) => {
    const answering = await reachable(boxes);
    return answering.sort((a, b) => b.free - a.free)[0]?.box;
  };
  return {
    name,
    async acquire(want) {
      if (config.boxes.length === 0) throw new Error(`provider ${name} lists no boxes; add one with \`vibestack-remote add ssh <host>\``);
      if (want.pinned) return byName(want.pinned);
      const assigned = readState<Assignment>("assign", want.worktree.key);
      if (assigned && config.boxes.some((box) => box.name === assigned.box)) {
        const recorded = byName(assigned.box);
        if ((await freeMemory(recorded)) >= 0) return recorded;
      }
      // Stick each worktree to one box so its node_modules and caches stay warm.
      const best = await bestOf(config.boxes.map(targetOf));
      if (!best) throw new Error(`provider ${name} has no reachable box; none of its ${config.boxes.length} ssh box(es) answered`);
      writeState("assign", want.worktree.key, { box: best.name } satisfies Assignment);
      return best;
    },
    async existing(want) {
      // `kind: "box"` is the reachable case of `Existing`; a recorded or
      // pinned box that does not answer is not reported as one. Probing
      // only: never writes an assignment or adopts another box.
      const assigned = want.pinned ? null : readState<Assignment>("assign", want.worktree.key);
      const name = want.pinned ?? (assigned && config.boxes.some((box) => box.name === assigned.box) ? assigned.box : null);
      if (!name) return { kind: "none" };
      const box = byName(name);
      return (await freeMemory(box)) >= 0 ? { kind: "box", box } : { kind: "none" };
    },
    async recover(want, failed) {
      await sshControl(failed.ssh, "exit");
      if ((await freeMemory(failed)) >= 0) return failed;
      if (want.pinned) throw new Error(`provider ${name} box ${failed.name} is pinned and did not answer`);
      const best = await bestOf(config.boxes.map(targetOf).filter((box) => box.name !== failed.name));
      if (!best) throw new Error(`provider ${name} has no reachable box; ${failed.name} failed and no other ssh box answered`);
      writeState("assign", want.worktree.key, { box: best.name } satisfies Assignment);
      return best;
    },
    async keepAlive() { /* always on */ },
    stayOn: () => null,
    async list() {
      return Promise.all(config.boxes.map(async (box) => {
        const target = targetOf(box);
        const free = await freeMemory(target);
        return { name: box.name, state: free >= 0 ? "reachable" : "unreachable", detail: box.host };
      }));
    },
    stop: () => Promise.reject(new Error("ssh boxes are always on; stop them with your hosting provider")),
    destroy: () => Promise.reject(new Error("ssh boxes are not created by vibestack; remove them from ~/.config/vibestack/remote.json")),
    images: null,
  };
}

export function providerFor(machine: MachineConfig, marker: RepoMarker | null): Provider {
  const name = marker?.provider || machine.defaultProvider || Object.keys(machine.providers)[0];
  const config = name ? machine.providers[name] : undefined;
  if (!name || !config) throw new Error("no remote provider is configured; run `vibestack-remote add boat` or `vibestack-remote add ssh <host>`");
  return config.kind === "boat" ? boatProvider(name, config) : poolProvider(name, config);
}
