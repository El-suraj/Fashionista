// Starts the built app (and optionally image workers) for the perf scripts, and stops
// exactly the processes it started.
import { spawn, type ChildProcess } from "node:child_process";
import { PERF_BASE_URL, PERF_PORT, perfEnv } from "./env";

export interface Started {
  base: string;
  log: () => string;
  stop: () => Promise<void>;
}

function killTree(p: ChildProcess) {
  const pid = p.pid;
  if (!pid || p.exitCode !== null) return Promise.resolve();
  if (process.platform !== "win32") {
    process.kill(-pid, "SIGTERM");
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => spawn("taskkill", ["/pid", String(pid), "/T", "/F"]).on("exit", () => resolve()));
}

export async function startApp(opts: { workers?: number; extraEnv?: Record<string, string> } = {}): Promise<Started> {
  const env = { ...process.env, ...perfEnv(), ...opts.extraEnv };
  let out = "";
  const procs: ChildProcess[] = [];
  const run = (cmd: string, name: string) => {
    const p = spawn(cmd, { env, shell: true, detached: process.platform !== "win32" });
    p.stdout?.on("data", (d) => (out += `[${name}] ${d}`));
    p.stderr?.on("data", (d) => (out += `[${name}] ${d}`));
    procs.push(p);
    return p;
  };
  run(`pnpm exec next start -p ${PERF_PORT}`, "web");
  for (let i = 0; i < (opts.workers ?? 0); i++) run("pnpm exec tsx worker/index.ts", `worker${i + 1}`);

  const stop = async () => {
    await Promise.all(procs.map(killTree));
  };
  try {
    const end = Date.now() + 120_000;
    for (;;) {
      try {
        const r = await fetch(`${PERF_BASE_URL}/api/v1/health`);
        if (r.ok) break;
      } catch {
        /* not up yet */
      }
      if (Date.now() > end) throw new Error(`The app didn't start:\n${out.slice(-3000)}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    const workersUp = () => (out.match(/\] \[worker [^\]]+\] started/g) ?? []).length;
    while (workersUp() < (opts.workers ?? 0)) {
      if (Date.now() > end) throw new Error(`Workers didn't start:\n${out.slice(-3000)}`);
      await new Promise((r) => setTimeout(r, 300));
    }
  } catch (e) {
    await stop();
    throw e;
  }
  return { base: PERF_BASE_URL, log: () => out, stop };
}
