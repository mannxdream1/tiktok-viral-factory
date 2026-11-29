// Shared helper for the admin CLIs. Reads ADMIN_BOOTSTRAP_SECRET and SERVER_URL from the
// environment (falling back to ./.dev.vars for local development). Never prints the secret.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

function devVars() {
  const p = join(dirname(fileURLToPath(import.meta.url)), "..", ".dev.vars");
  if (!existsSync(p)) return {};
  const out = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      args[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true);
    }
  }
  return args;
}

export async function adminPost(path, body) {
  const fallback = devVars();
  const secret = process.env.ADMIN_BOOTSTRAP_SECRET || fallback.ADMIN_BOOTSTRAP_SECRET;
  const server = (process.env.SERVER_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
  if (!secret) {
    console.error("ADMIN_BOOTSTRAP_SECRET is not set (export it, or put it in server/.dev.vars for local dev).");
    process.exit(2);
  }
  if (!/^https:\/\//.test(server) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(server)) {
    console.error(`Refusing to send the admin secret over plain HTTP to ${server}. Use https://.`);
    process.exit(2);
  }
  let res;
  try {
    res = await fetch(server + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`Could not reach ${server}: ${err.message}. Is the server running (npm run dev)?`);
    process.exit(1);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Error ${res.status}: ${json?.error?.message ?? res.statusText}`);
    process.exit(1);
  }
  return json;
}
