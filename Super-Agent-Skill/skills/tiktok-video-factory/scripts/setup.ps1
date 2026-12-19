# One-time setup for the TikTok Video Factory skill (Windows PowerShell).
$ErrorActionPreference = "Stop"
$SkillDir = Split-Path -Parent $PSScriptRoot
$App = Join-Path $SkillDir "app"
if (-not (Test-Path $App)) { Write-Host "ERROR: $App not found. Re-download the full skill zip."; exit 1 }
$HasPy = [bool](Get-Command py -ErrorAction SilentlyContinue)
if (-not $HasPy -and -not (Get-Command python -ErrorAction SilentlyContinue)) {
  Write-Host "MISSING: Python 3.10+. Install it: winget install Python.Python.3.12"; exit 1 }
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host "MISSING: FFmpeg. Install it: winget install Gyan.FFmpeg  (then open a new terminal)"; exit 1 }
$Venv = Join-Path $App ".venv"
if ($HasPy) { & py -3 -m venv $Venv } else { & python -m venv $Venv }
$VPy = Join-Path $App ".venv\Scripts\python.exe"
& $VPy -m pip install -q --upgrade pip
Write-Host "Installing Python packages (a few minutes)..."
& $VPy -m pip install -q -r (Join-Path $App "requirements.txt")
$envFile = Join-Path $App ".env"
if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $App ".env.example") $envFile }
& (Join-Path $PSScriptRoot "tvf.ps1") doctor
Write-Host "`nSetup done. Optional API keys go in: $envFile"
