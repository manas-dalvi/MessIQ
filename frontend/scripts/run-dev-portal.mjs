import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");
const nextBin = path.join(frontendRoot, "node_modules", "next", "dist", "bin", "next");

const [, , port, distDir, ...extraArgs] = process.argv;

if (!port || !distDir) {
  console.error("Usage: node scripts/run-dev-portal.mjs <port> <distDir> [next dev args...]");
  process.exit(1);
}

const child = spawn(process.execPath, [nextBin, "dev", "-p", port, ...extraArgs], {
  cwd: frontendRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_DIST_DIR: distDir,
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
