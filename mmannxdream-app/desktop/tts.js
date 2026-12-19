// Computer voices for voice-over in the desktop app: macOS `say`, Windows SAPI (System.Speech), Linux espeak-ng.
// Also starts the mxvoice HD voice server if it's installed. Plain Node so it can be tested without Electron.
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { findTool } = require("./ytdl");

const run = (cmd, args, opts = {}) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 8e6, timeout: 120000, windowsHide: true, ...opts }, (err, out, errOut) => err ? no(new Error(String(errOut || err.message).trim().slice(0, 300))) : ok(out)));
const PS_VOICES = "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; foreach($v in $s.GetInstalledVoices()){ if($v.Enabled){ $i=$v.VoiceInfo; \"$($i.Name)|$($i.Culture.Name)|$($i.Gender)\" } }";
const PS_SPEAK = "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice($env:MXV_VOICE); $s.Rate=[int]$env:MXV_RATE; $s.SetOutputToWaveFile($env:MXV_OUT); $s.Speak([IO.File]::ReadAllText($env:MXV_IN)); $s.Dispose()";
const LANG_NAMES = { en: "English", hi: "Hindi", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese", ja: "Japanese", zh: "Chinese", ar: "Arabic", ru: "Russian", ko: "Korean", ta: "Tamil", te: "Telugu", bn: "Bengali", mr: "Marathi", gu: "Gujarati", ur: "Urdu" };
const langName = (code) => { const [l, r] = String(code).split(/[-_]/); return (LANG_NAMES[l.toLowerCase()] || l) + (r ? ` (${r.toUpperCase()})` : ""); };

async function voices() {
  if (process.platform === "darwin") {
    const out = await run("say", ["-v", "?"]);
    return out.split("\n").map((l) => l.match(/^(.*?)\s+([a-z]{2,3}[_-][A-Za-z0-9]+)\s+#/)).filter(Boolean)
      .map((m) => ({ id: m[1].trim(), name: m[1].trim(), lang: m[2].replace("_", "-"), language: langName(m[2]), gender: "" }));
  }
  if (process.platform === "win32") {
    const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_VOICES]);
    return out.split(/\r?\n/).filter(Boolean).map((l) => { const [name, lang, g] = l.split("|"); return { id: name, name: name.replace(/^Microsoft\s+/, "").replace(/\s+Desktop$/, ""), lang, language: langName(lang || "en"), gender: /female/i.test(g) ? "female" : /male/i.test(g) ? "male" : "" }; });
  }
  const es = findTool("espeak-ng") || findTool("espeak"); if (!es) return [];
  const out = await run(es, ["--voices"]);
  return out.split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 4 && /^(en|hi)/.test(c[1]))
    .map((c) => ({ id: c[1], name: c[3].replace(/_/g, " "), lang: c[1], language: langName(c[1]), gender: /F/.test(c[2]) ? "female" : /M/.test(c[2]) ? "male" : "" }));
}

// Returns a Buffer with WAV audio.
async function synth(voice, text, speed = 1) {
  const t = String(text || "").slice(0, 3000).trim(); if (!t) throw new Error("Nothing to say.");
  const sp = Math.max(0.5, Math.min(2, Number(speed) || 1));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-tts-")), inF = path.join(dir, "in.txt"), outF = path.join(dir, "out.wav");
  try {
    fs.writeFileSync(inF, t, "utf8");
    if (process.platform === "darwin") await run("say", ["-v", String(voice), "-r", String(Math.round(180 * sp)), "--file-format=WAVE", "--data-format=LEI16@22050", "-o", outF, "-f", inF]);
    else if (process.platform === "win32") await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_SPEAK], { env: { ...process.env, MXV_VOICE: String(voice), MXV_RATE: String(Math.round((sp - 1) * 10)), MXV_IN: inF, MXV_OUT: outF } });
    else { const es = findTool("espeak-ng") || findTool("espeak"); if (!es) throw new Error("Install espeak-ng for computer voices."); await run(es, ["-v", String(voice), "-s", String(Math.round(170 * sp)), "-w", outF, "-f", inF]); }
    return fs.readFileSync(outF);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Starts `mxvoice serve` (HD voices) if it's installed and not already running.
let server = null;
async function health(port) { try { const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch (e) { return false; } }
async function startServer(port = 8787) {
  if (await health(port)) return { ok: true, already: true };
  const mx = findTool("mxvoice"); if (!mx) return { ok: false, error: "mxvoice isn't installed on this computer yet. Run the install commands above first." };
  if (!server || server.exitCode !== null) { server = spawn(mx, ["serve", "--port", String(port)], { stdio: "ignore", windowsHide: true }); server.on("error", () => { server = null; }); }
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 500)); if (await health(port)) return { ok: true }; if (!server) break; }
  return { ok: false, error: "The voice server didn't start. Try running mxvoice serve in Terminal to see why." };
}
function stopServer() { if (server && server.exitCode === null) try { server.kill(); } catch (e) {} server = null; }

module.exports = { voices, synth, startServer, stopServer };
