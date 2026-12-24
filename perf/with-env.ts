// Run a command against the TEST project:  tsx perf/with-env.ts <command…>
import { spawn } from "node:child_process";
import { perfEnv } from "./env";

const child = spawn(process.argv.slice(2).join(" "), { env: { ...process.env, ...perfEnv() }, shell: true, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
