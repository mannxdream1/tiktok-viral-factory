# Run the TikTok Video Factory CLI on Windows: tvf.ps1 <command> [options]
$SkillDir = Split-Path -Parent $PSScriptRoot
$App = Join-Path $SkillDir "app"
$VPy = Join-Path $App ".venv\Scripts\python.exe"
if (-not (Test-Path $VPy)) { Write-Host "Not set up yet. Run scripts\setup.ps1"; exit 1 }
if (-not $env:TVF_OUTPUT) { $env:TVF_OUTPUT = Join-Path $HOME "TikTokFactory\output" }
$env:OUTPUT_DIR = $env:TVF_OUTPUT
New-Item -ItemType Directory -Force $env:OUTPUT_DIR | Out-Null
$resolved = foreach ($a in $args) { if (Test-Path $a) { (Resolve-Path $a).Path } else { $a } }
Push-Location $App
try { & $VPy main.py @resolved; exit $LASTEXITCODE } finally { Pop-Location }
