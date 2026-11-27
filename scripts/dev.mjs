import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
try {
  const cargo = execFileSync(
    "rustup",
    ["which", "--toolchain", "1.90.0", "cargo"],
    { encoding: "utf8" },
  ).trim();
  process.env.PATH = dirname(cargo) + ":" + process.env.PATH;
} catch {}
const children = [];
const run = (cmd, args, cwd) => {
  const p = spawn(cmd, args, { cwd, stdio: "inherit", env: process.env });
  children.push(p);
  p.on("exit", (code) => {
    stop(code ?? 0);
  });
  return p;
};
function stop(code = 0) {
  for (const p of children) p.kill("SIGTERM");
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
run(
  "uv",
  [
    "run",
    "--python",
    "3.11",
    "uvicorn",
    "analyzer.app:app",
    "--host",
    "127.0.0.1",
    "--port",
    "8765",
  ],
  "services/analyzer",
);
run("pnpm", ["--filter", "@harmony/desktop", "dev"]);
run("pnpm", ["--filter", "@harmony/renderer", "dev"]);
if (!process.argv.includes("--web")) {
  const timer = setInterval(async () => {
    try {
      if ((await fetch("http://127.0.0.1:1420")).ok) {
        clearInterval(timer);
        run("pnpm", [
          "--filter",
          "@harmony/desktop",
          "tauri",
          "dev",
          "--no-watch",
        ]);
      }
    } catch {}
  }, 500);
}
