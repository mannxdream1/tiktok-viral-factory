// Build MmannXdream desktop apps: node build.mjs [darwin-arm64|darwin-x64|win32-x64 ...]
// Copies ../web into the app, packages with @electron/packager, zips into ../dist-desktop/.
import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname), out = path.resolve(here, "../dist-desktop");
fs.rmSync(path.join(here, "web"), { recursive: true, force: true });
fs.cpSync(path.resolve(here, "../web"), path.join(here, "web"), { recursive: true });
fs.mkdirSync(out, { recursive: true });
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ["darwin-arm64", "darwin-x64", "win32-x64"];
for (const t of targets) {
  const [platform, arch] = t.split("-");
  const [dir] = await packager({ dir: here, name: "MmannXdream", executableName: "MmannXdream", platform, arch, electronVersion: "33.2.1",
    out: path.join(out, "tmp"), overwrite: true, prune: true, asar: true, appBundleId: "io.github.mannxdream1.mmannxdream",
    icon: platform === "darwin" ? path.resolve(here, "../web/icons/icon.icns") : undefined,
    ignore: [/^\/build\.mjs$/, /^\/node_modules/, /^\/README\.md$/], appCopyright: "MmannXdream" });
  const zipName = `MmannXdream-${platform === "darwin" ? "mac" : "win"}-${arch}.zip`;
  fs.rmSync(path.join(out, zipName), { force: true });
  let cwd = dir, inner = "MmannXdream.app";
  if (platform !== "darwin") {                     // Windows: one "MmannXdream" folder at the zip root
    const named = path.join(path.dirname(dir), "MmannXdream"); fs.rmSync(named, { recursive: true, force: true });
    fs.renameSync(dir, named); cwd = path.dirname(named); inner = "MmannXdream";
  }
  execFileSync("zip", ["-qry", path.join(out, zipName), inner], { cwd });
  fs.rmSync(platform === "darwin" ? dir : path.join(cwd, inner), { recursive: true, force: true });
  console.log("built", zipName, (fs.statSync(path.join(out, zipName)).size / 1e6).toFixed(1) + " MB");
}
fs.rmSync(path.join(out, "tmp"), { recursive: true, force: true });
